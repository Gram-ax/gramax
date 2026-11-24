import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import { catalogResourceId } from "./catalogResourceId";
import { notificationsApiFor } from "./notificationsApiFor";

const readArticle: Command<{ ctx: Context; catalogName: string; articlePath: Path }, void> = Command.create({
	path: "enterprise/notifications/readArticle",

	kind: ResponseKind.none,

	async do({ ctx, catalogName, articlePath }) {
		const api = await notificationsApiFor(this._app, ctx);
		if (!api) return;
		const workspace = this._app.wm.current();
		const catalog = await workspace.getCatalog(catalogName, ctx);
		const resourceId = catalog && (await catalogResourceId(catalog));
		if (!resourceId) return;
		const article = catalog.findItemByItemRef<Article>(workspace.getFileProvider().getItemRef(articlePath));
		if (!article) return;

		await api.readByObject(resourceId, catalog.getRepositoryRelativePath(article.ref).value);
	},

	params(ctx, q) {
		return { ctx, catalogName: q.catalogName, articlePath: new Path(q.articlePath) };
	},
});

export default readArticle;
