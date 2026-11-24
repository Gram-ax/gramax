import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";
import { Command } from "../../types/Command";

const logout: Command<{ ctx: Context; id: WorkspacePath }, void> = Command.create({
	path: "enterpriseCloud/logout",

	kind: ResponseKind.json,

	middlewares: [new DesktopModeMiddleware()],

	async do({ ctx, id }) {
		const { enterpriseCloudManager } = this._app;
		const cloudConfig = await enterpriseCloudManager.getConfig();
		const cloudEnabled = cloudConfig.url && cloudConfig.enabled !== false;

		if (!cloudEnabled) return;

		await this._commands.enterpriseCloud.clearWorkspace.do({ ctx, id });
		await this._app.amp.current().logout(ctx.cookie);
	},

	params(ctx, q) {
		return { ctx, id: q.id };
	},
});

export default logout;
