import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import parseContent from "@core/FileStructue/Article/parseContent";
import getArticleBreadcrumbs, { type ArticleBreadcrumbItem } from "@ext/article/utils/getArticleBreadcrumbs";
import Localizer from "@ext/localization/core/Localizer";
import { getStoredQuestionsByContent } from "@ext/markdown/elements/question/render/logic/getStoredQuestionsByContent";
import type { StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import SecurityRules from "@ext/security/logic/SecurityRules";
import type { JSONContent } from "@tiptap/core";

export interface RenderContent {
	title: string;
	content: JSONContent;
	questions: Record<string, StoredQuestion>;
	articlePath: string;
	catalogName: string;
	breadcrumbs: ArticleBreadcrumbItem[];
}

const getNonEmptyString = (value: unknown): string | undefined =>
	typeof value === "string" && value.length > 0 ? value : undefined;

const getRenderContentByLogicPath: Command<
	{ ctx: Context; catalogName?: string; logicPath?: string },
	RenderContent | null
> = Command.create({
	path: "article/features/getRenderContentByLogicPath",
	kind: ResponseKind.json,

	async do({ ctx, catalogName, logicPath }) {
		const validCatalogName = getNonEmptyString(catalogName);
		const validLogicPath = getNonEmptyString(logicPath);
		if (!validCatalogName || !validLogicPath) return null;

		const { parser, parserContextFactory, wm } = this._app;
		const workspace = wm.current();

		const catalog = await workspace.getCatalog(validCatalogName, ctx);
		if (!catalog) return null;

		const logic = Localizer.trim(validLogicPath, catalog.props.supportedLanguages);
		const article = catalog.findArticle(logic, []);
		if (!article || !new SecurityRules(ctx.user).getItemFilter()(article, catalog)) return null;

		await parseContent(article, catalog, ctx, parser, parserContextFactory);
		const content = await article.parsedContent.read((p) => p.tree);

		return {
			title: article.getTitle(),
			content,
			questions: getStoredQuestionsByContent(content),
			articlePath: article.ref.path.value,
			catalogName: catalog.name,
			breadcrumbs: await getArticleBreadcrumbs(catalog, article),
		};
	},

	params(ctx, q) {
		return {
			ctx,
			catalogName: getNonEmptyString(q.catalogName),
			logicPath: getNonEmptyString(q.logicPath),
		};
	},
});

export default getRenderContentByLogicPath;
