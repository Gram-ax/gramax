import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import type { ReservedCatalogName } from "@core/FileStructue/Catalog/CatalogRegistry";
import { Command } from "../../types/Command";

/** Hidden catalogs included: their names and folders are taken all the same. */
export type CatalogNamesInUse = { names: string[]; reserved: ReservedCatalogName[] };

const getBrotherFileNames: Command<{ catalogName: string }, CatalogNamesInUse> = Command.create({
	path: "catalog/getBrotherFileNames",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware()],

	async do({ catalogName }) {
		const workspace = await this._app.wm.currentOrDefault();
		const own = catalogName?.toLowerCase();
		const others = Array.from(workspace.getAllCatalogs().values()).filter((c) => c.name !== catalogName);
		return {
			names: Array.from(new Set(others.flatMap((c) => [c.name, c.basePath.value]))),
			reserved: workspace.reservedCatalogNames().filter((r) => r.name.toLowerCase() !== own),
		};
	},

	params(ctx, q) {
		const catalogName = q.catalogName;
		return { ctx, catalogName };
	},
});

export default getBrotherFileNames;
