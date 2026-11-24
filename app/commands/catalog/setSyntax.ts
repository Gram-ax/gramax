import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import { type ReformatResult, reformatCatalog } from "@core/FileStructue/Catalog/reformatCatalog";
import { Command } from "../../types/Command";

/**
 * Rewrites the catalog after its syntax changed. `catalog/updateProps` calls it behind its
 * `isSyntaxChanged` gate; the same work without a gate is `catalog/reformat`, which the button in
 * catalog settings calls.
 */
const setSyntax: Command<{ ctx: Context; catalogName: string }, ReformatResult> = Command.create({
	path: "catalog/setSyntax",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware(), new DesktopModeMiddleware(), new ReloadConfirmMiddleware()],

	async do({ ctx, catalogName }) {
		const { wm, sitePresenterFactory, parser, formatter, parserContextFactory } = this._app;
		const catalog = await wm.current().getCatalog(catalogName, ctx);
		if (!catalog) return null;

		return reformatCatalog(
			catalog,
			{ parser, formatter, parserContextFactory, sitePresenter: sitePresenterFactory.fromContext(ctx) },
			ctx,
		);
	},

	params(ctx, q) {
		const catalogName = q.catalogName;
		return { ctx, catalogName };
	},
});

export default setSyntax;
