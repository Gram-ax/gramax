import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import CatalogProperty from "@ext/properties/logic/catalogProperty";

const set: Command<
	{ propertyName: string; values: string[]; catalogName: string; articlePath: Path; ctx: Context },
	void
> = Command.create({
	path: "article/property/set",

	kind: ResponseKind.none,

	middlewares: [new DesktopModeMiddleware(), new ReloadConfirmMiddleware()],

	async do({ catalogName, values, articlePath, propertyName, ctx }) {
		const { wm, resourceUpdaterFactory } = this._app;
		const workspace = wm.current();
		const catalog = await workspace.getCatalog(catalogName, ctx);
		if (!catalog) return;

		await new CatalogProperty(catalog, resourceUpdaterFactory).setValues(articlePath, propertyName, values);
	},

	params(ctx, q, body) {
		return {
			ctx,
			catalogName: q.catalogName,
			articlePath: new Path(q.articlePath),
			propertyName: q.propertyName,
			values: (body as { values?: string[] })?.values ?? [],
		};
	},
});

export default set;
