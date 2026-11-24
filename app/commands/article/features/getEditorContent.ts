import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import type { JSONContent } from "@tiptap/core";

const getEditorContent: Command<{ ctx: Context; articlePath: Path; catalogName: string }, JSONContent> = Command.create(
	{
		path: "article/features/getEditorContent",
		kind: ResponseKind.json,

		middlewares: [new DesktopModeMiddleware()],

		async do({ ctx, catalogName, articlePath }) {
			const { parser, parserContextFactory, wm } = this._app;
			const workspace = wm.current();

			const catalog = await workspace.getCatalog(catalogName, ctx);
			if (!catalog) return null;

			const article: Article = catalog.findItemByItemPath(articlePath);
			if (!article) return null;

			return (await parseContent(article, catalog, ctx, parser, parserContextFactory)).editTree;
		},

		params(ctx, q) {
			const catalogName = q.catalogName;
			const articlePath = new Path(q.articlePath);
			return { ctx, catalogName, articlePath };
		},
	},
);

export default getEditorContent;
