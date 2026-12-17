import { FRAGMENTS_DIRECTORY, GRAMAX_DIRECTORY } from "@app/config/const";
import { articleDependency, fragmentDependency, replayDependencies, vouchesFor } from "@core/ContentCache/Dependency";
import Path from "@core/FileProvider/Path/Path";
import type { Article, Content } from "@core/FileStructue/Article/Article";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import { hasNotReadyScope, type ResolvedArticle, type ScopeNotReady } from "@ext/articleProvider/logic/ArticleScopes";
import type ParserContext from "@ext/markdown/core/Parser/ParserContext/ParserContext";
import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import type {
	FragmentError,
	FragmentReference,
	FragmentRenderData,
} from "@ext/markdown/elements/fragment/edit/model/types";
import getFragmentScope from "@ext/markdown/elements/fragment/logic/getFragmentScope";
import type { MaterialReference } from "@ext/serach/Searcher";

export const parseFragment = async (fragment: Article, context: ParserContext): Promise<Content> => {
	const parse = async () => {
		const text = await fragment.getContent();
		context.dependOn(articleDependency(fragment, text));
		return context.parser.parse(text, context);
	};
	// A check of a cached parse or a trimmed material-usages parse neither reads nor writes fragment.parsedContent.
	if (context.parsesFromScratch() || context.getParsingPurpose?.() === "material-usages") return await parse();

	const markCurrent = fragment.beginParse();
	const cached = fragment.parsedContent.peek();
	if (cached?.dependencies.complete && !fragment.isParseStale() && vouchesFor(cached.dependencies, fragment)) {
		for (const name of context.getCatalog().articleScopes.dependenciesOf(fragment)) context.dependOnScope(name);
		replayDependencies(context, cached.dependencies);
		return cached;
	}

	let content: Content;
	const underLock = await fragment.parsedContent.tryWrite(async () => {
		content = await parse();
		markCurrent();
		return content;
	});
	// The lock is held by a parse that may itself be waiting on this one: a private copy, never cached, instead.
	return underLock ? content : await parse();
};

export const getFragmentRenderData = async (
	id: string,
	fragment: Article,
	context: ParserContext,
	reference?: MaterialReference,
): Promise<FragmentRenderData> => {
	const content = await parseFragment(fragment, context);
	const owner = context.getCatalog().name;

	return {
		id,
		title: fragment.getTitle(),
		content: content.tree.content,
		path: fragment.ref.path.value,
		owner,
		material: { kind: "fragment", owner, path: fragment.ref.path.removeExtraSymbols.value },
		reference,
	};
};

/** A scope that has not loaded its content may still hold the fragment. */
const firstNotReady = async (
	scopes: ReadonlyCatalog["articleScopes"],
	names: string[],
): Promise<ScopeNotReady | null> => {
	for (const name of names) {
		const notReady = await scopes.get(name).notReady?.();
		if (notReady) return notReady;
	}
	return null;
};

const notFound = async (
	catalog: ReadonlyCatalog,
	id: string,
	scope: string | undefined,
	unavailable: string[],
): Promise<FragmentError> => {
	const scopes = catalog.articleScopes;
	const titlesOf = (names: string[]) => names.map((name) => ({ name, title: scopes.get(name).title }));

	if (unavailable.length) return { reason: "unavailable", id, scopes: titlesOf(unavailable) };
	if (scope && !scopes.get(scope)) return { reason: "unknown-scope", id, scope };

	const searched = scope ? [scope] : scopes.names();
	const notReady = await firstNotReady(scopes, searched);
	if (notReady) return { reason: "scope-not-ready", id, state: notReady.state, text: notReady.text };

	if (scope) return { reason: "not-found-in-scopes", id, scopes: titlesOf(searched) };

	const path = new Path([GRAMAX_DIRECTORY, FRAGMENTS_DIRECTORY, `${id}.md`]).value;
	if (searched.length) return { reason: "not-found-in-scopes", id, scopes: titlesOf(searched), path };

	return { reason: "not-found", id, path };
};

const isTransient = (error: FragmentError | undefined) =>
	error?.reason === "unavailable" || error?.reason === "scope-not-ready";

const pathInOwner = ({ article, owner }: ResolvedArticle) =>
	(owner.basePath.subDirectory(article.ref.path) ?? article.ref.path).value;

const failed = (id: string, error?: FragmentError): FragmentRenderData => ({ id, title: null, content: null, error });

export const missingFragment = async (
	catalog: ReadonlyCatalog,
	id: string,
	scope: string | undefined,
	unavailable: string[],
): Promise<FragmentRenderData> => failed(id, await notFound(catalog, id, scope, unavailable));

export const resolveFragment = async (
	context: PrivateParserContext,
	{ id, type }: FragmentReference,
): Promise<FragmentRenderData> => {
	const scope = getFragmentScope(type);
	let resolved: ResolvedArticle | null = null;

	if (!id) return failed(id);
	const catalog = context.getCatalog();

	try {
		const queriedScopes: string[] = [];
		const lookup = await ArticleProvider.lookup(catalog, "fragment", id, scope, (name) => {
			queriedScopes.push(name);
			context.dependOnScope(name);
		});
		resolved = lookup.resolved;
		context.dependOn(fragmentDependency(catalog, scope, id, resolved));
		if (lookup.unavailable.length) context.markIncomplete();
		if (!resolved) {
			const missing = await missingFragment(catalog, id, scope, lookup.unavailable);
			if (isTransient(missing.error)) context.markIncomplete();
			return missing;
		}
		if (await hasNotReadyScope(catalog.articleScopes, queriedScopes.slice(0, -1))) context.markIncomplete();
		if (context.getEmbeddingChain().includes(resolved.article.ref.path.value))
			return failed(id, { reason: "cycle", id, path: pathInOwner(resolved) });

		const fragmentContext = context.createContext(resolved.article, resolved.owner);
		const data = await getFragmentRenderData(id, resolved.article, fragmentContext, {
			kind: "fragment",
			id,
			lookedUpIn: catalog.name,
			scope,
		});
		if (!scope) context.fragment.add(id);
		return { ...data, owner: resolved.owner.name, foreign: resolved.owner !== catalog };
	} catch {
		context.markIncomplete();
		return failed(
			id,
			resolved ? { reason: "failed", path: pathInOwner(resolved) } : { reason: "unavailable", id, scopes: [] },
		);
	}
};
