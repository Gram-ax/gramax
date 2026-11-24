import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import { WorkspacePermissionMiddleware } from "@core/Api/middleware/WorkspacePermissionMiddleware";
import { configureCatalogPermission, configureWorkspacePermission } from "@ext/security/logic/Permission/Permissions";
import { Command } from "../../types/Command";

const removeCloneCatalog: Command<{ catalogName: string }, void> = Command.create({
	path: "storage/removeCloneCatalog",

	middlewares: [
		new AuthorizeMiddleware(),
		new WorkspacePermissionMiddleware(configureWorkspacePermission, {
			permission: configureCatalogPermission,
			param: "catalogName",
		}),
		new ReloadConfirmMiddleware(),
	],

	async do({ catalogName }) {
		await this._app.wm.current().removeCatalog(catalogName, false);
	},

	params(_, q) {
		return { catalogName: q.catalogName };
	},
});

export default removeCloneCatalog;
