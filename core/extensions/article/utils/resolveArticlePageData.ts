import type { CommandTree } from "@app/commands";
import getPageDataContext from "@app/commands/pageData/getPageDataContext";
import type Application from "@app/types/Application";
import type PageDataContext from "@core/Context/PageDataContext";
import type { Article } from "@core/FileStructue/Article/Article";
import type { CatalogProps } from "@core/FileStructue/Catalog/CatalogProps";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import LastVisited from "@core/SitePresenter/LastVisited";
import type SitePresenter from "@core/SitePresenter/SitePresenter";
import type { ArticlePageData, PageError, UnreadableArticle } from "@core/SitePresenter/types/ArticlePage";
import type { ArticlePageDataParams } from "@core/SitePresenter/types/PageDataParams";
import logArticleError from "@ext/article/utils/logArticleError";
import { importSubscriptionsOnOpen } from "@ext/enterprise/notifications/logic/importCatalogSubscriptions";
import ErrorType from "@ext/errorHandlers/model/ErrorTypes";
import { GitVersion } from "@ext/git/core/model/GitVersion";
import Localizer from "@ext/localization/core/Localizer";
import { logError } from "@ext/loggers/opentelemetry";
import { isShowable, type ParsePosition } from "@ext/markdown/core/Parser/Error/ParsePosition";
import parseErrorSnippet from "@ext/markdown/core/Parser/Error/parseErrorSnippet";
import { GitTreeScopeParser } from "@ext/versioning/GitTreeScopeParser";
import isCatalogReadOnly from "@ext/workspace/utils/isCatalogReadOnly";
import type { Workspace } from "@ext/workspace/Workspace";

interface CatalogContext {
	catalog: ContextualCatalog<CatalogProps>;
	workspace: Workspace;
	isReadOnly: boolean;
	isCatalogReadOnly: boolean;
	dataProvider: SitePresenter;
	lastVisited: LastVisited;
}

type HandleArticlePageDataProps = ArticlePageDataParams & CatalogContext;

type HandleArticleErrorProps = ArticlePageDataParams & CatalogContext & { error: unknown };

type HandlePageDataResult = { data: ArticlePageData };

// The record spells an address the way the page does, the request the way the router does.
const isRemembered = (lastVisited: LastVisited, catalog: ContextualCatalog<CatalogProps>, pathname: string) => {
	const remembered = lastVisited.getLastVisitedArticle(catalog);
	return !!remembered && !!pathname && Localizer.sanitize(remembered) === Localizer.sanitize(pathname);
};

const prepareCatalogContext = async (app: Application, props: ArticlePageDataParams): Promise<CatalogContext> => {
	const { ctx, path, options } = props;
	const { wm, sitePresenterFactory } = app;

	const catalogName = path.split("/").filter((x) => x)?.[0];
	const catalog = (await wm.getCatalogOrFindAtAnyWorkspace(catalogName))?.ctx(ctx);
	const workspace = wm.current(); // `wm.getCatalogAtAnyWorkspace` can change workspace

	const catalogReadOnly = await isCatalogReadOnly(app, workspace, ctx, catalog);
	const isReadOnly = catalogReadOnly || Boolean(options?.diff && options.scope);

	const dataProvider = sitePresenterFactory.fromContext(ctx, isReadOnly);

	const config = await workspace.config();
	const lastVisited = new LastVisited(ctx, config.name);

	return { catalog, workspace, isReadOnly, isCatalogReadOnly: catalogReadOnly, dataProvider, lastVisited };
};

const handleArticlePageData = async (
	app: Application,
	commands: CommandTree,
	props: HandleArticlePageDataProps,
): Promise<HandlePageDataResult> => {
	const { customArticlePresenter } = app;
	const { ctx, path, pathname, catalog, dataProvider, lastVisited, options } = props;
	const splitPath = path.split("/").filter((x) => x);
	let data: ArticlePageData;

	if (!data) data = await dataProvider.getArticlePageDataByPath(splitPath, props.options);
	if (!data && options?.diff && options.oldScope && catalog?.repo?.gvc) {
		data = await commands.page.getDiffModeArticlePageData.do({ ctx, path, options });
	}

	if (data?.articleProps?.errorCode === 404 && !props.exactArticle && isRemembered(lastVisited, catalog, pathname))
		data = await dataProvider.getArticlePageDataByPath([catalog.name], options);

	if (!data) {
		const errorArticleName = catalog ? "Article404" : "Catalog404";
		const errorArticle = customArticlePresenter.getArticle(errorArticleName, { path });
		data = await dataProvider.getArticlePageData(errorArticle, catalog, { ...options, diff: undefined });
	}
	data.articleProps.errorCode = data.articleProps.errorCode || null;

	return { data };
};

type ErrorProps = { path?: string; reason?: string; content?: string; position?: ParsePosition };

/** What the page can say about a failure: the one point that holds both the parsed line and `bodyStartLine`. */
const unreadableArticle = (error: unknown, article: Article): UnreadableArticle => {
	const type = (error as { type?: string })?.type;
	if (type !== ErrorType.Parse && type !== ErrorType.Frontmatter) return undefined;

	const { position, content, reason, path } = ((error as { props?: ErrorProps })?.props ?? {}) as ErrorProps;
	const kind = type === ErrorType.Parse ? "markup" : "properties";
	const base: UnreadableArticle = { kind, reason, path: path ?? article?.ref?.path?.value };
	if (!isShowable(position) || !content) return base;

	// The yaml parser already counts in the file — the properties stand above the body.
	const bodyStartLine = kind === "markup" ? (article?.bodyStartLine ?? 1) : 1;
	return {
		...base,
		// The yaml parser draws its own ASCII listing in the message; only the sentence is kept.
		reason: reason?.split("\n")[0],
		line: position.line + bodyStartLine - 1,
		source: parseErrorSnippet(content, position.line, bodyStartLine),
		mismatch: position.mismatch && {
			...position.mismatch,
			// Counted in the body too, so shifted the same way.
			nodeLine: position.mismatch.nodeLine === null ? undefined : position.mismatch.nodeLine + bodyStartLine,
		},
	};
};

/** The same failure with everything only an author could use taken off it — `kind` is what stays. */
const withoutInternals = (pageError: PageError): PageError => {
	if (pageError?.kind === "markup" || pageError?.kind === "properties") return { kind: pageError.kind };
	if (pageError?.kind === "unknown") return { kind: "unknown" };
	return pageError;
};

const handleArticleError = async (app: Application, props: HandleArticleErrorProps): Promise<HandlePageDataResult> => {
	const { error, path, options, catalog, dataProvider } = props;
	const { customArticlePresenter, logger } = app;

	logger.logError(error as Error);
	logArticleError(error, path);
	let article: Article = null;

	try {
		article = (await dataProvider.getArticleByPathOfCatalog(path.split("/").filter((x) => x)))?.article ?? null;
	} catch {
		logError("article-by-path-not-found", undefined, { path });
	}

	const errorProps = (error as { props?: ErrorProps })?.props;
	const errorArticle = customArticlePresenter.getArticle(
		"500",
		{ path: errorProps?.path, reason: errorProps?.reason },
		article?.ref,
	);
	const data = await dataProvider.getArticlePageData(errorArticle, catalog, options);
	// A failure the parser can describe replaces the stand-in's plain «could not be opened».
	const described = unreadableArticle(error, article) ?? data.pageError;

	return { data: { ...data, pageError: app.conf.isReadOnly ? withoutInternals(described) : described } };
};

const resolveOldScope = async (
	props: ArticlePageDataParams,
	catalogContext: CatalogContext,
): Promise<ArticlePageDataParams> => {
	const { options } = props;
	if (!options?.diff || !options?.scope || options?.oldScope) return props;

	const scopeObj = GitTreeScopeParser.parse(options.scope);
	if (!scopeObj || typeof scopeObj !== "object" || !("commit" in scopeObj)) return props;

	const { gvc } = catalogContext.catalog?.repo ?? {};
	if (!gvc) return props;

	const parentHash = await gvc.getParentCommitHash(new GitVersion(scopeObj.commit));
	if (!parentHash) return props;

	return {
		...props,
		options: { ...options, oldScope: GitTreeScopeParser.toString({ commit: parentHash.toString() }) },
	};
};

const resolveArticlePageData = async (
	app: Application,
	commands: CommandTree,
	params: ArticlePageDataParams,
): Promise<{ data: ArticlePageData; context: PageDataContext }> => {
	// `page/getArticlePageData` takes `path` straight from the query string, so a client that asks
	// for page data with no article open sends nothing and `path` arrives as null (#910).
	// Normalize once here: every step below then reads it as "no catalog" and answers with
	// Catalog404 instead of throwing on `path.split`.
	const props: ArticlePageDataParams = { ...params, path: params.path ?? "" };

	const catalogContext = await prepareCatalogContext(app, props);
	if (catalogContext.catalog && !props.options?.diff && !props.options?.scope)
		void importSubscriptionsOnOpen(app, catalogContext.workspace, catalogContext.catalog);

	const resolvedProps = await resolveOldScope(props, catalogContext);

	let result: HandlePageDataResult;
	try {
		result = await handleArticlePageData(app, commands, { ...resolvedProps, ...catalogContext });
	} catch (error) {
		result = await handleArticleError(app, { error, ...props, ...catalogContext });
	}

	return {
		...result,
		context: await getPageDataContext({
			app,
			ctx: props.ctx,
			isArticle: true,
			userInfo: result.data?.catalogProps?.userInfo,
			isReadOnly: catalogContext.isReadOnly,
			isCatalogReadOnly: catalogContext.isCatalogReadOnly,
		}),
	};
};

export default resolveArticlePageData;
