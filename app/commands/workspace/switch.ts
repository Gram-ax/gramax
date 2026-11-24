import { ResponseKind } from "@app/types/ResponseKind";
import applyWorkspaceServices from "@app/utils/applyWorkspaceServices";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";
import { Command } from "../../types/Command";

const switchWorkspace: Command<{ id: WorkspacePath }, void> = Command.create({
	path: "workspace/switch",

	kind: ResponseKind.json,

	middlewares: [new DesktopModeMiddleware()],

	async do({ id }) {
		const { wm, settings } = this._app;
		// The web page load switches to the workspace it has already opened: a second instance would
		// not hear of a config refresh that lands on the first one.
		if (wm.maybeCurrent()?.path() !== id) await wm.setWorkspace(id);
		applyWorkspaceServices(settings, wm.current());
	},

	params(_ctx, q) {
		return { id: q.id };
	},
});

export default switchWorkspace;
