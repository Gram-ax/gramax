import { getExecutingEnvironment } from "@app/resolveModule/env";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import type BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import HiddenRules from "@core/FileStructue/Rules/HiddenRules/HiddenRule";
import type ResourceManager from "@core/Resource/ResourceManager";
import ArticleProvider, { type ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";
import { loadItemAtItemPath } from "@ext/articleProvider/logic/itemAtItemPath";
import type { RenderableTreeNode } from "@ext/markdown/core/render/logic/Markdoc";
import SecurityRules from "@ext/security/logic/SecurityRules";
import { hasScopeSeparator } from "@ext/versioning/addScopeToPath";
import type { JSONContent } from "@tiptap/core";

type ResourceApp = Pick<Application, "wm" | "parser" | "parserContextFactory">;

export type ResourceHost = { catalogName: string; articlePath: Path };

export type ResourceRequest = {
	articlePath: Path;
	providerType: ArticleProviderType;
	scope?: string;
	host?: ResourceHost;
	src: Path;
};

export type ResourceArticle = {
	article: Article;
	owner: ReadonlyCatalog;
	resourceManager: ResourceManager | null;
	absolutePath: Path | null;
	insideOwner: boolean;
	/** Set for a file outside `owner` that lies in a catalog the reader reads. */
	readableCatalog: BaseCatalog | null;
};

export type ResourceRefusal = {
	refused:
		| "no-article"
		| "owner-not-readable"
		| "article-not-readable"
		| "resource-outside-owner"
		| "resource-not-shown";
	attrs: Record<string, string>;
};

const findArticle = async (
	catalog: ContextualCatalog,
	{ articlePath, providerType, scope }: ResourceRequest,
): Promise<{ article?: Article; owner: ReadonlyCatalog; isScopedProvider?: boolean }> => {
	if (providerType === "fragment")
		return (await ArticleProvider.resolve(catalog, providerType, articlePath.value, scope)) ?? { owner: catalog };

	const article = providerType
		? ArticleProvider.getProvider(catalog, providerType).getArticle(articlePath.value)
		: catalog.findItemByItemPath<Article>(articlePath);
	if (!article && !providerType && hasScopeSeparator(catalog.basePath.nameWithExtension)) {
		if (catalog.basePath.subDirectory(articlePath) === null) return { owner: catalog };
		return {
			article: await loadItemAtItemPath<Article>(catalog, articlePath),
			owner: catalog,
			isScopedProvider: true,
		};
	}
	return { article, owner: catalog };
};

const liesInside = (owner: ReadonlyCatalog, absolutePath: Path) => owner.basePath.subDirectory(absolutePath) !== null;

export const resolvesInside = (owner: ReadonlyCatalog, resourceManager: ResourceManager, src: Path) =>
	liesInside(owner, resourceManager.getAbsolutePath(src));

// Markdoc tags, and in a catalog of XML syntax the editor's nodes as well, read the way the table of contents reads them.
export const holdsFragment = (node: RenderableTreeNode | JSONContent, id: string, owner: string): boolean => {
	if (!node || typeof node !== "object") return false;
	const name = "name" in node ? node.name : node.type;
	const attrs = "attributes" in node ? node.attributes : node.attrs;
	const isFragment = name === "Fragment" || name === "fragment";
	if (isFragment && attrs?.id === id && attrs?.owner === owner) return true;

	const children =
		isFragment && Array.isArray(attrs?.content) ? attrs.content : "children" in node ? node.children : node.content;
	return Array.isArray(children) && children.some((child) => holdsFragment(child, id, owner));
};

const hostShowsFragment = async (
	{ wm, parser, parserContextFactory }: ResourceApp,
	ctx: Context,
	host: ResourceHost,
	id: string,
	owner: ReadonlyCatalog,
): Promise<boolean> => {
	const catalog = await wm.current().getCatalog(host.catalogName, ctx);
	if (!catalog) return false;

	const article = catalog.findItemByItemPath<Article>(host.articlePath);
	if (!article) return false;
	const readable = [new SecurityRules(ctx.user).getItemFilter(), new HiddenRules().getItemFilter()];
	if (!readable.every((filter) => filter(article, catalog))) return false;

	const content = await parseContent(article, catalog, ctx, parser, parserContextFactory);
	return !!content && holdsFragment(content.renderTree, id, owner.name);
};

export const isShownBy = (resourceManager: ResourceManager, src: Path) => {
	const wanted = resourceManager.getAbsolutePath(src);
	return resourceManager.resources.some((resource) => resourceManager.getAbsolutePath(resource).compare(wanted));
};

/** A portal: the one place where the reader's rights, not the clone on their disk, decide which files they get. */
const servesReaders = () => getExecutingEnvironment() === "docportal";

/** Files an article's parse may refer to that a portal shows to no reader: its comments and the repository's own data. */
const isNeverShown = (resourceManager: ResourceManager, src: Path) =>
	!!src.nameWithExtension?.endsWith(".comments.yaml") ||
	resourceManager.getAbsolutePath(src).value.split("/").includes(".git");

/** Whether `src` of an article parsed in `owner` may be handed out: a portal hands out only the files it shows. */
export const servesFile = (owner: ReadonlyCatalog, resourceManager: ResourceManager, src: Path) =>
	!servesReaders() ||
	(resolvesInside(owner, resourceManager, src) &&
		isShownBy(resourceManager, src) &&
		!isNeverShown(resourceManager, src));

/** The catalog `absolutePath` lies in, when the reader reads it: a file another catalog's article shows is served to them. */
const readableCatalogOf = (app: Pick<Application, "wm">, ctx: Context, absolutePath: Path): BaseCatalog | null => {
	const target = app.wm.current().getBaseCatalogByPath(absolutePath);
	return target && SecurityRules.canReadCatalog(ctx.user, target.perms, target.name) ? target : null;
};

/** Why the reader may not read `article`, decided the way the page that shows it decides; `null` when they may. */
const refuseReading = async (
	app: ResourceApp,
	ctx: Context,
	{ articlePath, providerType, host }: ResourceRequest,
	{ article, owner }: Pick<ResourceArticle, "article" | "owner">,
): Promise<ResourceRefusal | null> => {
	if (!providerType) {
		if (new SecurityRules(ctx.user).getItemFilter()(article, owner)) return null;
		return { refused: "article-not-readable", attrs: { articlePath: articlePath.value } };
	}

	if (SecurityRules.canReadCatalog(ctx.user, owner.perms, owner.name)) return null;
	if (providerType === "fragment" && host && (await hostShowsFragment(app, ctx, host, articlePath.value, owner)))
		return null;
	return { refused: "owner-not-readable", attrs: { owner: owner.name } };
};

/**
 * The article to serve `src` of, parsed in the catalog that owns it. A reader who cannot read the owner of a fragment
 * reaches it only through a host they read that shows it. A portal serves only the files the article's own parse
 * refers to, inside the catalog that owns it or one the reader reads: rights on an article are not rights on every
 * file of its catalog.
 */
const findResourceArticle = async (
	app: ResourceApp,
	ctx: Context,
	catalog: ContextualCatalog,
	request: ResourceRequest,
): Promise<ResourceArticle | ResourceRefusal> => {
	const { articlePath, providerType, src } = request;
	const { article, owner, isScopedProvider } = await findArticle(catalog, request);
	if (!article) return { refused: "no-article", attrs: { articlePath: articlePath.value } };

	const refusal = await refuseReading(app, ctx, request, { article, owner });
	if (refusal) return refusal;

	// Taken from the parse itself: a reload may drop the cached one right after it is made.
	const { parsedContext } = await parseContent(article, owner, ctx, app.parser, app.parserContextFactory);
	const resourceManager = parsedContext.getResourceManager();
	const absolutePath = resourceManager?.getAbsolutePath(src) ?? null;
	const insideOwner = !!absolutePath && liesInside(owner, absolutePath);
	const readableCatalog = absolutePath && !insideOwner ? readableCatalogOf(app, ctx, absolutePath) : null;
	if (isScopedProvider && !insideOwner)
		return { refused: "resource-outside-owner", attrs: { src: src.value, owner: owner.name } };
	const confined = owner !== catalog || servesReaders();
	if (confined && absolutePath && !insideOwner && (providerType || !readableCatalog))
		return { refused: "resource-outside-owner", attrs: { src: src.value, owner: owner.name } };
	if (servesReaders() && !(isShownBy(resourceManager, src) && !isNeverShown(resourceManager, src)))
		return { refused: "resource-not-shown", attrs: { src: src.value, owner: owner.name } };

	return { article, owner, resourceManager, absolutePath, insideOwner, readableCatalog };
};

export default findResourceArticle;
