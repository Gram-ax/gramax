import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import { WorkspacePermissionMiddleware } from "@core/Api/middleware/WorkspacePermissionMiddleware";
import Path from "@core/FileProvider/Path/Path";
import { configureCatalogPermission, configureWorkspacePermission } from "@ext/security/logic/Permission/Permissions";
import { Command } from "../../types/Command";

const cancelClone: Command<{ path: Path }, void> = Command.create({
	path: "storage/cancelClone",

	middlewares: [
		new AuthorizeMiddleware(),
		new WorkspacePermissionMiddleware(configureWorkspacePermission, {
			permission: configureCatalogPermission,
			param: "path",
		}),
		new ReloadConfirmMiddleware(),
	],

	async do({ path }) {
		const workspace = await this._app.wm.currentOrDefault();
		const { rp } = this._app;
		const fs = workspace.getFileStructure();
		await rp.cancelClone(fs, workspace.folderOf(path.value) ?? path);
	},

	params(_, q) {
		return {
			path: new Path(q.path),
		};
	},
});

export default cancelClone;
