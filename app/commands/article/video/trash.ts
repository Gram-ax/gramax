import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import { isOnlyItsOwn, parseWith } from "@core/Resource/fileReferrers";
import ResourceTrash from "@core/Resource/ResourceTrash";
import openArticleFiles, { type ArticleFilesRef, articleFilesRefOf } from "@ext/media/logic/openArticleFiles";

const trash: Command<{ ctx: Context; ref: ArticleFilesRef; src: Path }, void> = Command.create({
	path: "article/video/trash",

	kind: ResponseKind.none,

	middlewares: [new DesktopModeMiddleware(), new ReloadConfirmMiddleware()],

	async do({ ctx, ref, src }) {
		const opened = await openArticleFiles(this._app, ctx, ref);
		if (!opened) return;
		const { fp, catalog, article } = opened;
		const parse = parseWith(this._app, ctx, catalog);
		await opened.write(async ({ videoFilePath }) => {
			const path = videoFilePath(src);
			if (path && (await isOnlyItsOwn(article, catalog, fp, path, parse)))
				await new ResourceTrash(fp).putAway(path);
		});
	},

	params(ctx, q) {
		return { ctx, ref: articleFilesRefOf(q.catalogName, q.articlePath, q.providerType), src: new Path(q.src) };
	},
});

export default trash;
