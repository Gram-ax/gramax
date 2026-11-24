import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import ResourceTrash from "@core/Resource/ResourceTrash";
import openArticleFiles, { type ArticleFilesRef, articleFilesRefOf } from "@ext/media/logic/openArticleFiles";

const restore: Command<{ ctx: Context; ref: ArticleFilesRef; src: Path }, boolean> = Command.create({
	path: "article/video/restore",

	kind: ResponseKind.json,

	middlewares: [new DesktopModeMiddleware(), new ReloadConfirmMiddleware()],

	async do({ ctx, ref, src }) {
		const opened = await openArticleFiles(this._app, ctx, ref);
		const restored = await opened?.write(async ({ videoFilePath }) => {
			const path = videoFilePath(src);
			return !!path && (await new ResourceTrash(opened.fp).take(path, path));
		});
		return !!restored;
	},

	params(ctx, q) {
		return { ctx, ref: articleFilesRefOf(q.catalogName, q.articlePath, q.providerType), src: new Path(q.src) };
	},
});

export default restore;
