import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type PageDataContext from "@core/Context/PageDataContext";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import { renderAppContent } from "../Components/renderAppContent";
import { ArticleDataService, type Options } from "./ArticleDataService";
import type { HtmlData, InitialArticleData } from "./ArticleTypes";
import type { StaticSite } from "./StaticSiteBuilder";

export const STATIC_WORKSPACE_PATH = "/";

class StaticRenderer {
	private _articleDataService: ArticleDataService;

	constructor(
		private _app: Application,
		options: Options,
	) {
		this._articleDataService = new ArticleDataService(_app, options);
	}

	async *render(catalog: Catalog, site: StaticSite): AsyncGenerator<HtmlData> {
		for (const { articlePageDataContext, catalogProps, articlesPageData } of await this._getData(catalog)) {
			const context = this._getStaticGenerationContext(articlePageDataContext);

			for await (const articlePageData of articlesPageData) {
				const articleData = { ...articlePageData, catalogProps, openGraphData: null };
				const logicPath = articlePageData.articleProps.logicPath;

				let htmlContent: ReturnType<typeof renderAppContent>;
				try {
					htmlContent = renderAppContent(articleData, articlePageDataContext, site.prefix);
				} catch (e) {
					e.message = `Failed to render article "${logicPath}"\n${e.message}`;
					throw e;
				}

				yield {
					htmlContent,
					initialData: { data: { articlePageData, catalogProps }, context },
					logicPath,
				};
			}
		}
	}

	// The page renders with the original context and hydrates with this one.
	private _getStaticGenerationContext(pageDataContext: PageDataContext): PageDataContext {
		const { workspace } = pageDataContext;
		return {
			...pageDataContext,
			workspace: {
				...workspace,
				current: STATIC_WORKSPACE_PATH,
				workspaces: [{ ...workspace.workspaces[0], path: STATIC_WORKSPACE_PATH }],
			},
		};
	}

	private async _getData(catalog: Catalog): Promise<InitialArticleData[]> {
		const language = RouterPathProvider.parsePath(catalog.name).language;
		const ctx = await this._app.contextFactory.fromWeb({ language });

		return await this._getArticlesData(catalog.ctx(ctx).deref, ctx);
	}

	private async _getArticlesData(catalog: Catalog, ctx: Context): Promise<InitialArticleData[]> {
		const sp = this._app.sitePresenterFactory.fromContext(ctx);
		const initialArticleData: InitialArticleData[] = [];

		const getData = async (currentCatalog: Catalog) => {
			const { article } = sp.getArticleOfCatalog(currentCatalog.ctx(ctx), [currentCatalog.name]);
			initialArticleData.push(...(await this._getArticleDataItems(currentCatalog, ctx, article)));
		};
		await getData(catalog);

		return initialArticleData;
	}

	private async _getArticleDataItems(
		catalog: Catalog,
		ctx: Context,
		defaultArticle: Article,
	): Promise<InitialArticleData[]> {
		return catalog.props.supportedLanguages?.length
			? await this._articleDataService.getMultiLangArticlesPageData(catalog)
			: [await this._articleDataService.getArticlesPageData(ctx, catalog, defaultArticle, catalog.name)];
	}
}

export default StaticRenderer;
