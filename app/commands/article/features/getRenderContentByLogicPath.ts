import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import parseContent from "@core/FileStructue/Article/parseContent";
import getArticleBreadcrumbs, { type ArticleBreadcrumbItem } from "@ext/article/utils/getArticleBreadcrumbs";
import Localizer from "@ext/localization/core/Localizer";
import type { RenderableTreeNodes } from "@ext/markdown/core/render/logic/Markdoc";
import SecurityRules from "@ext/security/logic/SecurityRules";

export interface RenderContent {
	title: string;
	content: RenderableTreeNodes;
	articlePath: string;
	catalogName: string;
	breadcrumbs: ArticleBreadcrumbItem[];
}

const getRenderContentByLogicPath: Command<{ ctx: Context; catalogName: string; logicPath: string }, RenderContent> =
	Command.create({
		path: "article/features/getRenderContentByLogicPath",
		kind: ResponseKind.json,

		async do({ ctx, catalogName, logicPath }) {
			const { parser, parserContextFactory, wm } = this._app;
			const workspace = wm.current();

			const catalog = await workspace.getCatalog(catalogName, ctx);
			if (!catalog) return null;

			const logic = Localizer.trim(logicPath, catalog.props.supportedLanguages);
			const article = catalog.findArticle(logic, []);
			if (!article || !new SecurityRules(ctx.user).getItemFilter()(article, catalog)) return null;

			await parseContent(article, catalog, ctx, parser, parserContextFactory);

			return {
				title: article.getTitle(),
				content: await article.parsedContent.read((p) => p.renderTree),
				articlePath: article.ref.path.value,
				catalogName: catalog.name,
				breadcrumbs: await getArticleBreadcrumbs(catalog, article),
			};
		},

		params(ctx, q) {
			const catalogName = q.catalogName;
			return { ctx, catalogName, logicPath: q.logicPath };
		},
	});

export default getRenderContentByLogicPath;
