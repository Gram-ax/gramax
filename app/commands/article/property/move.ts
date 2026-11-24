import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import CatalogProperty from "@ext/properties/logic/catalogProperty";

const move: Command<
	{
		propertyName: string;
		from: string | null;
		to: string | null;
		catalogName: string;
		articlePath: Path;
		ctx: Context;
	},
	void
> = Command.create({
	path: "article/property/move",

	kind: ResponseKind.none,

	middlewares: [new DesktopModeMiddleware(), new ReloadConfirmMiddleware()],

	async do({ catalogName, from, to, articlePath, propertyName, ctx }) {
		const { wm, resourceUpdaterFactory } = this._app;
		const workspace = wm.current();
		const catalog = await workspace.getCatalog(catalogName, ctx);
		if (!catalog) return;

		await new CatalogProperty(catalog, resourceUpdaterFactory).moveValue(articlePath, propertyName, from, to);
	},

	params(ctx, q, body) {
		const { from = null, to = null } = (body as { from?: string; to?: string }) ?? {};
		return {
			ctx,
			catalogName: q.catalogName,
			articlePath: new Path(q.articlePath),
			propertyName: q.propertyName,
			from,
			to,
		};
	},
});

export default move;
