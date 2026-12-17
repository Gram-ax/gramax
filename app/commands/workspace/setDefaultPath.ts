import { ResponseKind } from "@app/types/ResponseKind";
import applyWorkspaceServices from "@app/utils/applyWorkspaceServices";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import Path from "@core/FileProvider/Path/Path";
import { Command } from "../../types/Command";

const setDefaultPath: Command<{ path: Path }, void> = Command.create({
	path: "workspace/setDefaultPath",

	kind: ResponseKind.none,

	middlewares: [new DesktopModeMiddleware()],

	async do({ path }) {
		const { wm } = this._app;
		const workspacePath = await wm.addWorkspace(path.value, null, true);
		await wm.setWorkspace(workspacePath);
		wm.setDefaultPath(path);
		await wm.saveWorkspaces();
		applyWorkspaceServices(this._app.settings, wm.current());
	},

	params(_ctx, q) {
		return { path: new Path(q.path) };
	},
});

export default setDefaultPath;
