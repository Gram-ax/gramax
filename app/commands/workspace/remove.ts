import { ResponseKind } from "@app/types/ResponseKind";
import applyWorkspaceServices from "@app/utils/applyWorkspaceServices";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";
import { Command } from "../../types/Command";

const remove: Command<{ ctx: Context; id: WorkspacePath }, void> = Command.create({
	path: "workspace/remove",

	kind: ResponseKind.json,

	middlewares: [new DesktopModeMiddleware()],

	async do({ id }) {
		await this._app.wm.removeWorkspace(id);
		applyWorkspaceServices(this._app.settings, this._app.wm.maybeCurrent());
	},

	params(ctx, q) {
		return { ctx, id: q.id };
	},
});

export default remove;
