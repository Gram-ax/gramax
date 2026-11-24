import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import { restoreDeletedFile } from "@core/Resource/writeResource";
import type { ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";
import openArticleFiles from "@ext/media/logic/openArticleFiles";
import { Command } from "../../../types/Command";

const restore: Command<
	{ src: Path; catalogName: string; articlePath: Path; ctx: Context; providerType: ArticleProviderType },
	{ restored: boolean }
> = Command.create({
	path: "article/resource/restore",

	kind: ResponseKind.json,

	middlewares: [new DesktopModeMiddleware(), new ReloadConfirmMiddleware()],

	async do({ src, catalogName, articlePath, ctx, providerType }) {
		const target = await openArticleFiles(this._app, ctx, { catalogName, articlePath, providerType });
		return { restored: !!target && (await restoreDeletedFile(this._app, ctx, target, src)) };
	},

	params(ctx, q) {
		return {
			ctx,
			src: new Path(q.src),
			catalogName: q.catalogName,
			articlePath: new Path(q.articlePath),
			providerType: q.providerType as ArticleProviderType,
		};
	},
});

export default restore;
