import { ResponseKind } from "@app/types/ResponseKind";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import { WorkspacePermissionMiddleware } from "@core/Api/middleware/WorkspacePermissionMiddleware";
import type Context from "@core/Context/Context";
import { configureCatalogPermission } from "@ext/security/logic/Permission/Permissions";
import { AuthorizeMiddleware } from "../../../../core/logic/Api/middleware/AuthorizeMiddleware";
import { Command } from "../../../types/Command";

const abort: Command<{ ctx: Context; catalogName: string }, void> = Command.create({
	path: "versionControl/mergeConflict/abort",

	kind: ResponseKind.none,

	middlewares: [
		new AuthorizeMiddleware(),
		new WorkspacePermissionMiddleware(configureCatalogPermission),
		new ReloadConfirmMiddleware(),
	],

	async do({ ctx, catalogName }) {
		const { rp, wm } = this._app;
		const workspace = wm.current();
		const catalog = await workspace.getContextlessCatalog(catalogName);
		if (!catalog) return;
		const storage = catalog.repo.storage;
		if (!storage) return;
		const sourceData = rp.getSourceData(ctx, await storage.getSourceName());
		const state = await catalog.repo.getState();
		await state.abortMerge(sourceData);
		await catalog.update();
	},

	params(ctx, q) {
		const catalogName = q.catalogName;
		return { ctx, catalogName };
	},
});

export default abort;
