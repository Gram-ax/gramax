import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { Article } from "@core/FileStructue/Article/Article";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type { Item } from "@core/FileStructue/Item/Item";
import type { ResolvedArticle } from "@ext/articleProvider/logic/ArticleScopes";
import getFragmentScope from "@ext/markdown/elements/fragment/logic/getFragmentScope";
import { type ListedTool, TOOLS_SCOPE, workspaceToolsServer } from "@ext/workspaceTools"; // workspace-tools seam
import assert from "assert";
import { agentConfig } from "../../core/agentConfig";
import type { CopiedFile } from "../parser/adapters/adapter";
import { LinkAdapter } from "../parser/adapters/linkAdapter";
import { AgentFragments, FRAGMENT_STORAGE_TAG_RE, type FragmentTag } from "../parser/agentFragments";
import { CatalogItemLookup } from "./catalogPaths";

export type FragmentRef = {
	id: string;
	address: CatalogItemLookup;
	workspace: boolean;
	copiedFiles?: CopiedFile[];
	deletedFiles?: string[];
};

export type FragmentUsage = { articles: number; catalogs: number; incomplete?: true };

export type FragmentArticles = { found: { catalog: ContextualCatalog; item: Item }[]; complete: boolean };

export type FragmentReport = ReturnType<CatalogItemLookup["asAgentJSON"]> & {
	usage: FragmentUsage;
	copiedFiles?: CopiedFile[];
	deletedFiles?: string[];
};

const EMPTY_DOC = { type: "doc", content: [{ type: "paragraph", content: [] }] };

export class CatalogFragments {
	private constructor() {}

	static async refOf(owner: ContextualCatalog, resolved: ResolvedArticle, id: string): Promise<FragmentRef> {
		const address = await AgentFragments.addressOf(owner, resolved);
		return { id, address, workspace: !LinkAdapter.isFragmentItemPath(address.itemPath) };
	}

	static workspaceTools(app: Application, ctx: Context): Promise<ListedTool[]> {
		return workspaceToolsServer.listTools(app.wm.current(), ctx.user, "fragment");
	}

	static async identify(
		catalog: ContextualCatalog,
		item: Item,
		workspaceTools: ListedTool[],
	): Promise<FragmentRef | null> {
		const id = item.ref.path.name;
		if ((await catalog.customProviders.fragmentProvider.getArticle(id)) === item)
			return CatalogFragments.refOf(catalog, { article: item as Article, owner: catalog }, id);

		const tool = workspaceTools.find(
			({ owner, article }) => owner.name === catalog.name && article.ref.path.value === item.ref.path.value,
		);
		return tool ? CatalogFragments.refOf(catalog, { article: item as Article, owner: catalog }, tool.id) : null;
	}

	static async editable(
		app: Application,
		ctx: Context,
		resolved: ResolvedArticle,
	): Promise<{ catalog: ContextualCatalog; article: Article }> {
		const catalog = await app.wm.current().getCatalog(resolved.owner.name, ctx);
		assert(catalog, `Catalog "${resolved.owner.name}" of the fragment is not available for editing`);
		const path = resolved.article.ref.path;
		const article =
			(await catalog.customProviders.fragmentProvider.findArticleByPath(path)) ??
			catalog.findItemByItemPath<Article>(path);
		assert(article, `Fragment ${path.value} is not in the working copy of catalog "${catalog.name}"`);
		return { catalog, article };
	}

	static async create(
		app: Application,
		ctx: Context,
		catalog: ContextualCatalog,
		id: string,
		title: string,
	): Promise<{ catalog: ContextualCatalog; article: Article }> {
		const { formatter, parserContextFactory, parser } = app;
		const article = await catalog.customProviders.fragmentProvider.create(
			id,
			EMPTY_DOC,
			formatter,
			parserContextFactory,
			parser,
			ctx,
			{ title },
		);
		return { catalog, article };
	}

	static async articlesWith(
		app: Application,
		ctx: Context,
		fragment: FragmentRef,
		limit = Number.POSITIVE_INFINITY,
	): Promise<FragmentArticles> {
		const { found, complete } = await CatalogFragments._articlesWithEach(app, ctx, [fragment], limit);
		return { found: found[0]!, complete };
	}

	static async usage(app: Application, ctx: Context, fragment: FragmentRef): Promise<FragmentUsage> {
		const [usage] = await CatalogFragments._usages(app, ctx, [fragment]);
		return usage!;
	}

	static async report(app: Application, ctx: Context, fragments: FragmentRef[]): Promise<FragmentReport[]> {
		const usages = await CatalogFragments._usages(app, ctx, fragments);
		return fragments.map(({ address, copiedFiles, deletedFiles }, i) => ({
			...address.asAgentJSON(),
			usage: usages[i]!,
			...(copiedFiles?.length ? { copiedFiles } : {}),
			...(deletedFiles?.length ? { deletedFiles } : {}),
		}));
	}

	static async shownIn(
		app: Application,
		ctx: Context,
		fragments: FragmentRef[],
		catalogName?: string,
		itemPath?: string,
	): Promise<boolean> {
		if (!fragments.length || !catalogName || !itemPath) return false;
		const catalog = await CatalogItemLookup.getReadableCatalog(app, ctx, catalogName).catch(() => null);
		const item = catalog && CatalogItemLookup.findItem(catalog, itemPath);
		if (!item) return false;
		const tags = await CatalogFragments._tagsIn(item as Article);
		for (const fragment of fragments) if (await CatalogFragments._showsAny(catalog, fragment, tags)) return true;
		return false;
	}

	private static async _usages(app: Application, ctx: Context, fragments: FragmentRef[]): Promise<FragmentUsage[]> {
		const { found, complete } = await CatalogFragments._articlesWithEach(app, ctx, fragments);
		return found.map((articles) => {
			const catalogs = new Set(articles.map(({ catalog }) => catalog.name)).size;
			return complete
				? { articles: articles.length, catalogs }
				: { articles: articles.length, catalogs, incomplete: true };
		});
	}

	private static async _articlesWithEach(
		app: Application,
		ctx: Context,
		fragments: FragmentRef[],
		limit = Number.POSITIVE_INFINITY,
	): Promise<{ found: FragmentArticles["found"][]; complete: boolean }> {
		const deadline = Date.now() + agentConfig.searchScanDeadlineMs;
		const found = fragments.map((): FragmentArticles["found"] => []);
		const allNames = Array.from(app.wm.current().getAllCatalogs().keys());
		const names = new Set(
			fragments.flatMap((fragment) => (fragment.workspace ? allNames : [fragment.address.catalogName])),
		);
		for (const name of names) {
			const catalog = await CatalogItemLookup.getReadableCatalog(app, ctx, name).catch(() => null);
			if (!catalog) continue;
			for (const item of catalog.getContentItems()) {
				if (Date.now() > deadline) return { found, complete: false };
				if (!CatalogItemLookup.canRead(ctx, catalog, item)) continue;
				const tags = await CatalogFragments._tagsIn(item);
				for (const [i, fragment] of fragments.entries()) {
					if (!(await CatalogFragments._showsAny(catalog, fragment, tags))) continue;
					if (found[i]!.length === limit) return { found, complete: false };
					found[i]!.push({ catalog, item });
				}
			}
		}
		return { found, complete: true };
	}

	private static async _tagsIn(article: Article): Promise<FragmentTag[]> {
		const content = await article.getContent();
		if (!AgentFragments.hasStorageTags(content)) return [];
		return AgentFragments.matchOutsideCode(content, FRAGMENT_STORAGE_TAG_RE).map(AgentFragments.fromStorageTag);
	}

	private static async _showsAny(catalog: ContextualCatalog, fragment: FragmentRef, tags: FragmentTag[]) {
		for (const tag of tags) if (await CatalogFragments._shows(catalog, fragment, tag)) return true;
		return false;
	}

	private static async _shows(catalog: ContextualCatalog, fragment: FragmentRef, tag: FragmentTag): Promise<boolean> {
		if (tag.id !== fragment.id) return false;
		const scope = getFragmentScope(tag.type);
		if (!fragment.workspace) return !scope && catalog.name === fragment.address.catalogName;
		if (scope) return scope === TOOLS_SCOPE;
		return !(await catalog.customProviders.fragmentProvider.getArticle(tag.id));
	}
}
