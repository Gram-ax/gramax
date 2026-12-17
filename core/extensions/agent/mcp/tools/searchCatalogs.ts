import type { CommandTree } from "@app/commands";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import { getDescendantArticleIds } from "@ext/serach/utils/getDescendantArticleIds";
import { agentConfig } from "../../core/agentConfig";
import { getAgentMode } from "../../core/agentMode";
import { AgentArticleParser } from "../parser";
import { AgentFragments } from "../parser/agentFragments";
import { fail, ok, type ToolExecutionContext, type ToolExecutionResult } from "../tool";
import { CatalogFragments } from "../utils/catalogFragments";
import { CatalogItemLookup } from "../utils/catalogPaths";
import { type ContentMatcher, type LineMatch, LineMatcher } from "../utils/lines";
import { type CatalogSearchResults, SearchResults } from "../utils/searchResults";

type SearchCatalogsInput = {
	query?: string;
	fragment?: string;
	catalogName?: string;
	itemPath?: string;
	recursive?: boolean;
	regex?: boolean;
	maxHits?: number;
	maxMatches?: number;
};

type SearchScope = { refPath: string; recursive: boolean };

function timeoutSignal(ms: number): AbortSignal | undefined {
	if (typeof AbortSignal === "undefined" || typeof AbortSignal.timeout !== "function") return undefined;
	return AbortSignal.timeout(ms);
}

function parseNdjsonDoneLine(line: string): boolean {
	const trimmed = line.trim();
	if (!trimmed) return false;
	try {
		const item = JSON.parse(trimmed) as { type?: string };
		return item.type === "done";
	} catch {
		return false;
	}
}

function followParentAbort(parent: AbortSignal | undefined, child: AbortController): () => void {
	if (!parent) return () => {};
	const onAbort = () => child.abort();
	if (parent.aborted) {
		child.abort();
	} else {
		parent.addEventListener("abort", onAbort, { once: true });
	}
	return () => parent.removeEventListener("abort", onAbort);
}

async function waitUntilIndexingProgressDone(
	search: CommandTree["search"],
	parentSignal: AbortSignal | undefined,
): Promise<void> {
	const ac = new AbortController();
	const unfollow = followParentAbort(parentSignal, ac);
	try {
		if (ac.signal.aborted) {
			throw new DOMException("The operation was aborted.", "AbortError");
		}
		const { iterator } = await search.getIndexingProgress.do({
			type: undefined,
			resourceFilter: undefined,
			signal: ac.signal,
		});
		let buffer = "";
		try {
			for await (const chunk of iterator) {
				buffer += chunk;
				const lines = buffer.split("\n");
				buffer = lines.pop() ?? "";
				for (const line of lines) {
					if (parseNdjsonDoneLine(line)) {
						ac.abort();
						return;
					}
				}
			}
		} catch (e) {
			if (e instanceof DOMException && e.name === "AbortError") return;
			throw e;
		}
	} finally {
		unfollow();
	}
}

async function resolveScopeRefPath(
	{ ctx }: ToolExecutionContext,
	catalog: ContextualCatalog,
	catalogName: string,
	itemPath: string,
): Promise<string> {
	const resolved = await CatalogItemLookup.resolveReadable(ctx, catalog, catalogName, itemPath);
	if (!resolved) throw new Error(`Item not found: ${itemPath}`);
	return resolved.item.ref.path.value;
}

async function resolveScopeRefPaths(
	{ app }: ToolExecutionContext,
	catalogName: string,
	scope: SearchScope,
): Promise<Set<string>> {
	if (!scope.recursive) return new Set([scope.refPath]);
	const contextless = await app.wm.current().getContextlessCatalog(catalogName);
	return new Set(await getDescendantArticleIds(contextless, scope.refPath));
}

async function scanCatalogWithMatcher(
	{ app, ctx, commands, sessionId }: ToolExecutionContext,
	catalog: ContextualCatalog,
	matcher: ContentMatcher,
	maxHits: number,
	maxMatches: number,
	scopeRefPaths?: Set<string>,
): Promise<CatalogSearchResults> {
	const { searchScanDeadlineMs } = agentConfig;
	const wmFp = app.wm.current().getFileProvider();
	const hits: CatalogSearchResults["hits"] = [];
	const deadline = Date.now() + searchScanDeadlineMs;

	const articles = catalog
		.getContentItems()
		.filter((item) => !scopeRefPaths || scopeRefPaths.has(item.ref.path.value))
		.filter((item) => CatalogItemLookup.canRead(ctx, catalog, item))
		.map((item) => ({ item, lookup: CatalogItemLookup.fromCatalogItem(catalog, item) }));
	const fragments =
		scopeRefPaths || getAgentMode() === "readOnly"
			? []
			: (await catalog.customProviders.fragmentProvider.getArticleList()).map((item) => ({
					item,
					lookup: new CatalogItemLookup(
						catalog.name,
						AgentFragments.itemPathOf(item.ref.path.name),
						item.getTitle() ?? "",
					),
				}));

	for (const { item, lookup } of [...articles, ...fragments]) {
		if (Date.now() > deadline) return { hits, hasMore: true };

		let rawMatches: LineMatch[];
		try {
			rawMatches = LineMatcher.findAll(await wmFp.read(item.ref.path), matcher, maxMatches + 1);
		} catch {
			continue;
		}
		if (!rawMatches.length) continue;
		if (hits.length === maxHits) return { hits, hasMore: true };

		const agentView = await SearchResults.resolveAgentViewMatches(
			() => AgentArticleParser.open(app, ctx, commands, catalog, item, sessionId),
			matcher,
			maxMatches,
			SearchResults.withoutLineNumbers(rawMatches),
		);
		hits.push({ ...lookup.asAgentJSON(), ...agentView });
	}

	return { hits, hasMore: false };
}

async function searchFragmentUsages(
	{ app, ctx }: ToolExecutionContext,
	href: string,
	maxHits: number | undefined,
): Promise<ToolExecutionResult> {
	const separator = href.indexOf("/");
	const catalogName = href.slice(0, separator);
	const itemPath = href.slice(separator + 1);
	const catalog = separator > 0 ? await CatalogItemLookup.getReadableCatalog(app, ctx, catalogName) : null;
	const resolved = catalog && (await CatalogItemLookup.resolve(catalog, catalogName, itemPath));
	const fragment =
		resolved &&
		(await CatalogFragments.identify(catalog, resolved.item, await CatalogFragments.workspaceTools(app, ctx)));
	if (!fragment) return fail(`Fragment not found: ${href}`);

	const { found, complete } = await CatalogFragments.articlesWith(
		app,
		ctx,
		fragment,
		SearchResults.resolveMaxHits(maxHits),
	);
	const hits = found.map(({ catalog: owner, item }) => CatalogItemLookup.fromCatalogItem(owner, item).asAgentJSON());
	return ok(complete ? { hits } : { hits, hasMore: true });
}

export async function runSearchCatalogs(context: ToolExecutionContext): Promise<ToolExecutionResult> {
	const { app, ctx, input, commands, sessionId } = context;
	const {
		query = "",
		fragment,
		catalogName,
		itemPath,
		recursive,
		regex,
		maxHits,
		maxMatches,
	} = input as SearchCatalogsInput;
	if (fragment?.trim() && getAgentMode() !== "readOnly") {
		if (query.trim() || catalogName || itemPath || regex || maxMatches !== undefined)
			return fail("fragment is searched alone: pass only fragment and maxHits");
		try {
			return await searchFragmentUsages(context, fragment.trim(), maxHits);
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			return fail(`Failed to search catalogs: ${msg}`);
		}
	}
	const cat = catalogName?.trim();
	const scopePath = itemPath?.trim();
	if (scopePath && !cat) return fail("catalogName is required when itemPath is set");
	if (maxMatches !== undefined && !scopePath) return fail("itemPath is required when maxMatches is set");
	const queryText = query.trim();
	if (!queryText) return fail("query is required");
	const isRegex = regex === true;
	if (isRegex && !cat) return fail("catalogName is required when regex is true");

	const { searchCatalogsMaxMatchesPerHit, searchCatalogsMaxMatchesLimit } = agentConfig;
	let hitsLimit: number;
	let matchesLimit: number;
	let matcher: ContentMatcher;
	try {
		hitsLimit = SearchResults.resolveMaxHits(maxHits);
		matchesLimit = SearchResults.resolveMaxMatches(
			maxMatches,
			searchCatalogsMaxMatchesPerHit,
			searchCatalogsMaxMatchesLimit,
		);
		matcher = LineMatcher.build(queryText, isRegex);
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return fail(isRegex ? `Invalid search request: ${msg}` : msg);
	}

	let catalog: ContextualCatalog | null = null;
	let scope: SearchScope | undefined;
	try {
		if (isRegex || scopePath) {
			catalog = await CatalogItemLookup.getReadableCatalog(app, ctx, cat);
			if (!catalog) throw new Error("Catalog not found");
		}
		if (scopePath) {
			const refPath = await resolveScopeRefPath(context, catalog, cat, scopePath);
			scope = { refPath, recursive: recursive === true };
		}
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return fail(`Failed to search catalogs: ${msg}`);
	}

	if (isRegex) {
		try {
			const scopeRefPaths = scope && (await resolveScopeRefPaths(context, cat, scope));
			const results = await scanCatalogWithMatcher(
				context,
				catalog,
				matcher,
				hitsLimit,
				matchesLimit,
				scopeRefPaths,
			);
			return ok(results.hasMore ? results : { hits: results.hits });
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			return fail(`Failed to search catalogs: ${msg}`);
		}
	}

	const { searchTimeoutMs, searchIndexProgressWaitMs } = agentConfig;
	const progressWaitSignal = timeoutSignal(searchIndexProgressWaitMs);

	try {
		await commands.search.resetSearchData.do({
			type: undefined,
			force: false,
			catalogName: cat || undefined,
		});
		await waitUntilIndexingProgressDone(commands.search, progressWaitSignal);
		const searchSignal = timeoutSignal(searchTimeoutMs);
		const results = await commands.search.searchCommand.do({
			ctx,
			signal: searchSignal,
			query: queryText,
			catalogName: cat || undefined,
			articleRefFilter: scope?.refPath,
			propertyFilter: undefined,
			resourceFilter: undefined,
			articlesLanguage: undefined,
		});
		const compacted = await SearchResults.compact({
			app,
			ctx,
			commands,
			sessionId,
			raw:
				scope && !scope.recursive
					? results.filter((result) => result.type === "article" && result.refPath === scope.refPath)
					: results,
			maxHits: hitsLimit,
			maxMatchesPerHit: matchesLimit,
			matcher,
		});
		return ok(compacted.hasMore ? compacted : { hits: compacted.hits });
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		return fail(`Failed to search catalogs: ${msg}`);
	}
}
