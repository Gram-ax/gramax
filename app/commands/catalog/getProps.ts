import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import type Context from "@core/Context/Context";
import type { ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import SecurityRules from "@ext/security/logic/SecurityRules";
import { Command } from "../../types/Command";

const getProps: Command<{ ctx: Context; catalogName: string }, ClientCatalogProps> = Command.create({
	path: "catalog/getProps",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware()],

	async do({ ctx, catalogName }) {
		const { wm, sitePresenterFactory } = this._app;
		const workspace = wm.current();

		const catalog = await workspace.getCatalog(catalogName, ctx);
		if (!catalog || !SecurityRules.canReadCatalog(ctx.user, catalog.perms, catalog.name)) return;
		return sitePresenterFactory.fromContext(ctx).serializeCatalogProps(catalog);
	},

	params(ctx, q) {
		const catalogName = q.catalogName;
		return { ctx, catalogName };
	},
});

export default getProps;
