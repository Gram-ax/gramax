import { ResponseKind } from "@app/types/ResponseKind";
import isWorkspaceCatalogTitleTaken from "@app/utils/isWorkspaceCatalogTitleTaken";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import { normalizeCatalogTitle } from "@core/FileStructue/Catalog/catalogTitle";
import { Command } from "../../types/Command";

const checkTitleAvailability: Command<
	{ ctx: Context; catalogName: string; title: string; publishing?: boolean; refresh?: boolean },
	{ available: boolean | null }
> = Command.create({
	path: "catalog/checkTitleAvailability",
	kind: ResponseKind.json,
	middlewares: [new AuthorizeMiddleware(), new DesktopModeMiddleware()],

	async do({ ctx, catalogName, title, publishing, refresh }) {
		const catalogs = this._app.wm.current().getAllCatalogs();
		const catalog = catalogs.get(BaseCatalog.parseName(catalogName).name);
		if (!catalog || (!publishing && normalizeCatalogTitle(catalog.props.title) === normalizeCatalogTitle(title)))
			return { available: true };
		const taken = await isWorkspaceCatalogTitleTaken(this._app, ctx, catalog.name, title, refresh);
		return { available: taken === undefined ? null : !taken };
	},

	params(ctx, q, body) {
		return {
			ctx,
			catalogName: q.catalogName ?? "",
			title: typeof body?.title === "string" ? body.title : "",
			publishing: body?.publishing === true,
			refresh: body?.refresh === true,
		};
	},
});

export default checkTitleAvailability;
