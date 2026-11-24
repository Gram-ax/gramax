import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import { isOnlyItsOwn, parseWith } from "@core/Resource/fileReferrers";
import { trashThenDelete } from "@core/Resource/trashResources";
import type { ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";
import openArticleFiles from "@ext/media/logic/openArticleFiles";
import { Command } from "../../../types/Command";

const remove: Command<
	{ src: Path; articlePath: Path; catalogName: string; ctx: Context; providerType: ArticleProviderType },
	void
> = Command.create({
	path: "article/resource/remove",

	kind: ResponseKind.none,

	middlewares: [new DesktopModeMiddleware()],

	async do({ src, articlePath, catalogName, ctx, providerType }) {
		if (!src?.value) return;
		const opened = await openArticleFiles(this._app, ctx, { catalogName, articlePath, providerType });
		if (!opened) return;
		const { fp, catalog, article } = opened;

		const file = (await opened.read())?.resourceManager.getAbsolutePath(src);
		if (!file || !(await isOnlyItsOwn(article, catalog, fp, file, parseWith(this._app, ctx, catalog)))) return;
		await opened.write(({ resourceManager }) =>
			trashThenDelete(this._app.appTrash, fp, catalog, resourceManager, src, ctx),
		);
	},

	params(ctx, q) {
		const src = new Path(q.src);
		const catalogName = q.catalogName;
		const articlePath = new Path(q.articlePath);
		const providerType = q.providerType as ArticleProviderType;
		return { ctx, src, catalogName, articlePath, providerType };
	},
});

export default remove;
