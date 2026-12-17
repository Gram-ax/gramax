import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type { Category } from "@core/FileStructue/Category/Category";
import "@core/utils/asyncUtils";
import type { SearchArticleResult, SearchResultItem } from "@ext/serach/Searcher";
import { agentConfig } from "../../core/agentConfig";
import { AgentArticleParser } from "../parser";
import type { AgentFileListing } from "../parser/agentFileHandler";
import { AgentFragments } from "../parser/agentFragments";
import { CatalogItemLookup } from "./catalogPaths";
import { type ContentMatcher, type LineMatch, LineMatcher } from "./lines";

export type SearchMatch = {
	line: number | null;
	text: string;
	endLine?: number;
	endText?: string;
	fragment?: string;
};

export type CatalogSearchResults = { hits: CatalogSearchHit[]; hasMore: boolean };

type HitMatches = { matches: SearchMatch[]; moreMatches?: true };

export type AgentViewMatches = HitMatches & { files?: AgentFileListing[] };

type CatalogSearchHit = ReturnType<CatalogItemLookup["asAgentJSON"]> & AgentViewMatches;

type CompactSearchResultsArgs = {
	app: Application;
	ctx: Context;
	commands: CommandTree;
	sessionId?: string;
	raw: unknown;
	maxHits: number;
	maxMatchesPerHit: number;
	matcher: ContentMatcher;
};

export class SearchResults {
	static resolveMaxHits(value: unknown): number {
		if (value === undefined || value === null || value === "") return agentConfig.searchHitsDefault;

		const parsed = Number(value);
		if (!Number.isInteger(parsed) || parsed < 1) throw new Error("maxHits must be an integer starting from 1");
		return Math.min(parsed, agentConfig.searchHitsMax);
	}

	static resolveMaxMatches(value: unknown, fallback: number, limit: number): number {
		if (value === undefined || value === null || value === "") return fallback;

		const parsed = Number(value);
		if (!Number.isInteger(parsed) || parsed < 1) throw new Error("maxMatches must be an integer starting from 1");
		return Math.min(parsed, limit);
	}

	static limitMatches(matches: SearchMatch[], maxMatches: number): HitMatches {
		if (matches.length <= maxMatches) return { matches };
		return { matches: matches.slice(0, maxMatches), moreMatches: true };
	}

	static withoutLineNumbers(matches: LineMatch[]): SearchMatch[] {
		return matches.map(({ text, endText }) => (endText ? { line: null, text, endText } : { line: null, text }));
	}

	static async resolveAgentViewMatches(
		openParser: () => Promise<AgentArticleParser>,
		matcher: ContentMatcher,
		maxMatchesPerHit: number,
		fallback: SearchMatch[],
	): Promise<AgentViewMatches> {
		try {
			const parser = await openParser();
			const markdown = await parser.getMarkdownForAgent();
			const fileHandles = parser.fileHandles;
			const withFileNames = SearchResults._withFileNames(matcher, fileHandles?.listIn(markdown) ?? []);
			const found = SearchResults._withFragments(
				markdown,
				LineMatcher.findAll(markdown, withFileNames, maxMatchesPerHit + 1),
			);
			if (!found.length) return SearchResults.limitMatches(fallback, maxMatchesPerHit);
			const limited = SearchResults.limitMatches(found, maxMatchesPerHit);
			const files = fileHandles?.listIn(
				limited.matches.map(({ text, endText = "" }) => `${text}\n${endText}`).join("\n"),
			);
			return files?.length ? { ...limited, files } : limited;
		} catch {
			return SearchResults.limitMatches(fallback, maxMatchesPerHit);
		}
	}

	private static _withFragments(markdown: string, matches: LineMatch[]): SearchMatch[] {
		const fragmentLines = AgentFragments.blockLines(markdown);
		if (!fragmentLines.size) return matches;
		return matches.map((match) => {
			const fragment = fragmentLines.get(match.line);
			return fragment ? { ...match, fragment } : match;
		});
	}

	private static _withFileNames(matcher: ContentMatcher, files: AgentFileListing[]): ContentMatcher {
		const addresses = files
			.filter(({ originalFilename }) => matcher(originalFilename, 0))
			.map(({ itemPath }) => new RegExp(`${itemPath}(?!\\d)`, "g"));
		if (!addresses.length) return matcher;

		return (content, fromOffset) => {
			let first = matcher(content, fromOffset);
			for (const address of addresses) {
				address.lastIndex = fromOffset;
				const found = address.exec(content);
				if (found && (!first || found.index < first.start)) {
					first = { start: found.index, end: found.index + found[0].length };
				}
			}
			return first;
		};
	}

	static async compact(args: CompactSearchResultsArgs): Promise<CatalogSearchResults> {
		const { raw, maxHits } = args;
		if (!Array.isArray(raw)) return { hits: [], hasMore: false };

		const articles = raw.filter((x): x is SearchArticleResult => !!x && typeof x === "object" && "refPath" in x);
		const page = articles.slice(0, maxHits);
		const resolved: (CatalogSearchHit | null)[] = new Array(page.length);
		const catalogs = new Map<string, ContextualCatalog>();

		await page.forEachAsync(async (hit, index) => {
			const catalogName = hit.catalog.name;
			let catalog = catalogs.get(catalogName);
			if (!catalog) {
				catalog = await args.app.wm.current().getCatalog(catalogName, args.ctx);
				catalogs.set(catalogName, catalog);
			}

			resolved[index] = await SearchResults._compactHit(args, catalog, hit);
		});

		return {
			hits: resolved.filter((hit): hit is CatalogSearchHit => hit !== null),
			hasMore: articles.length > maxHits,
		};
	}

	private static async _compactHit(
		args: CompactSearchResultsArgs,
		catalog: ContextualCatalog,
		hit: SearchArticleResult,
	): Promise<CatalogSearchHit | null> {
		const itemPath = catalog.toCatalogRelativePath(new Path(hit.refPath))?.value;
		if (!itemPath) return null;

		const catalogName = hit.catalog.name;
		const item = catalog.findItemByItemPath(new Path(hit.refPath));
		const lookup = item
			? CatalogItemLookup.fromCatalogItem(catalog, item)
			: new CatalogItemLookup(catalogName, itemPath);

		const probeLimit = args.maxMatchesPerHit + 1;
		const indexMatches = SearchResults._indexSnippetMatches(hit, probeLimit);
		if (!item)
			return { ...lookup.asAgentJSON(), ...SearchResults.limitMatches(indexMatches, args.maxMatchesPerHit) };

		const agentView = await SearchResults.resolveAgentViewMatches(
			() =>
				AgentArticleParser.open(
					args.app,
					args.ctx,
					args.commands,
					catalog,
					item as Article | Category,
					args.sessionId,
				),
			args.matcher,
			args.maxMatchesPerHit,
			indexMatches,
		);

		return { ...lookup.asAgentJSON(), ...agentView };
	}

	private static _indexSnippetMatches(hit: SearchArticleResult, maxMatchesPerHit: number): SearchMatch[] {
		const snippets: string[] = [];
		SearchResults._collectSnippets(hit.items, snippets);

		return snippets
			.filter(Boolean)
			.slice(0, maxMatchesPerHit)
			.map((text) => ({ line: null, text: text.slice(0, agentConfig.searchMatchLineMaxChars) }));
	}

	private static _collectSnippets(items: SearchResultItem[], acc: string[]): void {
		for (const item of items) {
			if ("searchText" in item && item.searchText) {
				acc.push(item.searchText);
			}
			if ("items" in item && item.items.length) {
				SearchResults._collectSnippets(item.items as SearchResultItem[], acc);
			}
		}
	}
}
