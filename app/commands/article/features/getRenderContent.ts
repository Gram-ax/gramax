import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article, Content } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import HiddenRules from "@core/FileStructue/Rules/HiddenRules/HiddenRule";
import type { ClientArticleProps } from "@core/SitePresenter/SitePresenter";
import getArticleBreadcrumbs, { type ArticleBreadcrumbItem } from "@ext/article/utils/getArticleBreadcrumbs";
import linkCreator from "@ext/markdown/elements/link/render/logic/linkCreator";
import { getStoredQuestionsByContent } from "@ext/markdown/elements/question/render/logic/getStoredQuestionsByContent";
import type { StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import SecurityRules from "@ext/security/logic/SecurityRules";
import type { JSONContent } from "@tiptap/core";

const getRenderContent: Command<
	{ ctx: Context; articlePath: Path; catalogName: string; articleRelativePath: Path },
	{
		title: string;
		path: string;
		catalogName: string;
		content: JSONContent;
		articleProps: ClientArticleProps;
		questions: Record<string, StoredQuestion>;
		breadcrumbs: ArticleBreadcrumbItem[];
	}
> = Command.create({
	path: "article/features/getRenderContent",
	kind: ResponseKind.json,

	async do({ ctx, catalogName, articlePath, articleRelativePath }) {
		const { parser, parserContextFactory, sitePresenterFactory, wm } = this._app;
		const workspace = wm.current();
		let error = null;
		let errorArticleData = { title: "", content: "" };

		if (!articleRelativePath.value) return null;
		const path = articlePath.parentDirectoryPath.join(articleRelativePath);
		const currentCatalog = await workspace.getCatalog(catalogName, ctx);
		if (!currentCatalog) return null;

		const catalog = await workspace.getCatalog(
			linkCreator.getLinkedCatalogName(articleRelativePath.value, articlePath, currentCatalog, workspace),
			ctx,
		);
		if (!catalog) return null;
		const article: Article = catalog.findItemByItemPath(path);
		if (!article) return null;

		const securityFilter = new SecurityRules(ctx.user).getItemFilter();
		const securityFilterStatus = securityFilter(article, catalog);

		const filter = new HiddenRules().getItemFilter();
		const hiddenFilterStatus = filter(article, catalog);

		if (!securityFilterStatus || !hiddenFilterStatus) return null;

		const sp = sitePresenterFactory.fromContext(ctx);

		let parsed: Content;
		try {
			parsed = await parseContent(article, catalog, ctx, parser, parserContextFactory);
		} catch (e) {
			error = e;
			errorArticleData = await this._commands.article.features.getCustomArticle.do({
				name: "500",
				props: {
					type: "Parse",
				},
			});

			errorArticleData.content = JSON.parse(errorArticleData.content);
		}

		return {
			path: path.value,
			catalogName: catalog.name,
			title: error ? errorArticleData.title : article.getTitle(),
			content: error ? (errorArticleData.content as unknown as JSONContent) : parsed.tree,
			articleProps: await sp.serializeArticleProps(article, await catalog?.getPathname(article), catalog),
			questions: error ? {} : getStoredQuestionsByContent(parsed.tree),
			breadcrumbs: await getArticleBreadcrumbs(catalog, article),
			error,
		};
	},

	params(ctx, q) {
		const catalogName = q.catalogName;
		const articlePath = new Path(q.articlePath);
		const articleRelativePath = new Path(q.articleRelativePath);
		return { ctx, catalogName, articlePath, articleRelativePath };
	},
});

export default getRenderContent;
