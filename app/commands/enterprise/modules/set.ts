import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type { ModuleOptions } from "@ext/enterprise/types/UserSettings";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";

const setModules: Command<{ workspacePath: WorkspacePath; modules: ModuleOptions }, void> = Command.create({
	path: "enterprise/modules/set",

	middlewares: [new DesktopModeMiddleware()],

	kind: ResponseKind.none,

	async do({ workspacePath, modules }) {
		const config = this._app.wm.getWorkspaceConfig(workspacePath)?.config?.inner();

		await this._commands.workspace.edit.do({
			data: {
				path: workspacePath,
				...config,
				enterprise: {
					...config.enterprise,
					modules: modules,
				},
			},
		});
	},

	params(_ctx, q, body) {
		return { workspacePath: q.path, modules: body };
	},
});

export default setModules;
