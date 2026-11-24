import getPageDataContext from "@app/commands/pageData/getPageDataContext";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { Article } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type { ReadonlyBaseCatalog, ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type { Category } from "@core/FileStructue/Category/Category";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import type SitePresenter from "@core/SitePresenter/SitePresenter";
import type { ClientArticleProps, ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import { resolveRootCategory } from "@ext/localization/core/catalogExt";
import type { RenderableTreeNode } from "@ext/markdown/core/render/logic/Markdoc";
import assert from "assert";
import type { ExtendedArticlePageData, InitialArticleData } from "./ArticleTypes";
import { getItemLinks, replacePathIfNeeded } from "./NavigationUtils";

export type StaticArticlePageData = {
	mode: "read";
	content: RenderableTreeNode;
	articleProps: ClientArticleProps;
};

export interface Options {
	pdfTemplates?: string[];
	wordTemplates?: string[];
	aiEnabled?: boolean;
	advertiseVersions?: boolean;
}

export class ArticleDataService {
	constructor(
		private readonly _app: Application,
		private readonly _options: Options,
	) {}

	async getArticlesPageData(
		context: Context,
		catalog: Catalog,
		defaultArticle: Article,
		defaultArticleLogicPath: string,
	): Promise<InitialArticleData> {
		const sitePresenter = this._app.sitePresenterFactory.fromContext(context);
		const articlesPageData: ExtendedArticlePageData[] = [];

		const getArticle404InitialData = async () => {
			const itemLinks = await getItemLinks(catalog, "", sitePresenter);

			const article404 = this._app.customArticlePresenter.getArticle("Article404", {});
			const article404PageData = {
				...(await this._getStaticArticlePageData(article404, catalog, context)),
				itemLinks,
			};
			article404PageData.articleProps.logicPath = defaultArticleLogicPath;
			articlesPageData.push(article404PageData);
		};

		const processArticleForPageData = async (pathname: string) => {
			const logicPath = RouterPathProvider.getLogicPath(pathname);
			const article = catalog.findArticle(logicPath, []);

			articlesPageData.push(await this._createArticlePageData(article, catalog, sitePresenter, context));

			if ((article as Category).items) {
				for (const item of (article as Category).items) {
					await processArticleForPageData(item.logicPath);
				}
			}
		};

		const nav = await sitePresenter.getCatalogNav(catalog, "");

		if (!catalog.props.resolvedView) await getArticle404InitialData();

		const defaultArticlePageData = await this._createArticlePageData(
			defaultArticle,
			catalog,
			sitePresenter,
			context,
		);
		defaultArticlePageData.articleProps.logicPath = defaultArticleLogicPath;
		articlesPageData.push(defaultArticlePageData);

		for (const item of nav) {
			await processArticleForPageData(item.pathname);
		}

		const articlePageDataContext = await this._getAnonymizedPageDataContext(context);

		const catalogProps = await this._getCatalogProps(sitePresenter, catalog);

		return { catalogProps, articlesPageData, articlePageDataContext };
	}

	async getMultiLangArticlesPageData(catalog: Catalog): Promise<InitialArticleData[]> {
		const defaultLogicPath = catalog.name;
		return catalog.props.supportedLanguages.mapAsync(async (language) => {
			const ctx = await this._app.contextFactory.fromWeb({ language });
			const sp = this._app.sitePresenterFactory.fromContext(ctx);
			const contextual = catalog.ctx(ctx);
			let article = sp.getArticleOfCatalog(contextual, [defaultLogicPath]).article;
			let articleLogicPath = defaultLogicPath;

			if (!article) {
				const root = resolveRootCategory(contextual, contextual.props, ctx.contentLanguage);
				articleLogicPath = root.logicPath;
				const splittedPath = articleLogicPath.split("/").filter((x) => x);

				article = sp.getArticleOfCatalog(contextual, splittedPath).article;
				if (!article) article = this._app.customArticlePresenter.getArticle("welcome");
			}

			return await this.getArticlesPageData(ctx, catalog, article, articleLogicPath);
		});
	}

	async getArticle404InitialData(
		catalog: Catalog,
		sitePresenter: SitePresenter,
		context: Context,
		logicPath: string,
	): Promise<ExtendedArticlePageData> {
		const itemLinks = await getItemLinks(catalog, "", sitePresenter);

		const article404 = this._app.customArticlePresenter.getArticle("Article404", { logicPath });

		return {
			...(await this._getStaticArticlePageData(article404, catalog, context)),
			itemLinks,
		};
	}

	private async _getCatalogProps(sitePresenter: SitePresenter, catalog: Catalog) {
		const props = await this._getAnonymizedCatalogProps(sitePresenter, catalog);
		props.link.pathname = RouterPathProvider.getLogicPath(props.link.pathname);
		return props;
	}

	private async _getAnonymizedPageDataContext(ctx: Context) {
		const pageDataContext = await getPageDataContext({
			ctx,
			app: this._app,
			isArticle: true,
			isReadOnly: true,
		});
		pageDataContext.user.info = null;
		pageDataContext.wordTemplates = this._options.wordTemplates || [];
		pageDataContext.pdfTemplates = this._options.pdfTemplates || [];
		pageDataContext.conf.ai.enabled = this._options.aiEnabled ?? false;
		return pageDataContext;
	}

	private async _getAnonymizedCatalogProps(
		sitePresenter: SitePresenter,
		catalog: ReadonlyBaseCatalog,
	): Promise<ClientCatalogProps> {
		const props = await sitePresenter.serializeCatalogProps(catalog as ReadonlyCatalog);
		props.repositoryName = null;
		props.sourceName = null;
		props.userInfo = null;
		if (!this._options.advertiseVersions) props.resolvedVersions = null;
		return props;
	}

	private async _createArticlePageData(
		article: Article,
		catalog: Catalog,
		sitePresenter: SitePresenter,
		context: Context,
	): Promise<ExtendedArticlePageData> {
		const itemLinks = await getItemLinks(catalog, article.ref.path.value, sitePresenter);

		return {
			...(await this._getStaticArticlePageData(article, catalog, context)),
			itemLinks,
		};
	}

	private async _getStaticArticlePageData(
		article: Article,
		catalog: Catalog,
		context: Context,
	): Promise<StaticArticlePageData> {
		assert(article, "Article must be provided to getStaticArticlePageData");
		assert(catalog, "Catalog must be provided to getStaticArticlePageData");
		const sp = this._app.sitePresenterFactory.fromContext(context);
		await parseContent(article, catalog, context, this._app.parser, this._app.parserContextFactory);
		const articleProps = await sp.serializeArticleProps(article, await catalog.getPathname(article), catalog);
		articleProps.ref.path = replacePathIfNeeded(articleProps.ref.path, catalog);
		return {
			mode: "read",
			content: await article.parsedContent.read((p) => p.renderTree),
			articleProps,
		};
	}
}
