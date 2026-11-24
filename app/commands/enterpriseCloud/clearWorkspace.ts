import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";
import getStorageNameByData from "@ext/storage/logic/utils/getStorageNameByData";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";
import { Command } from "../../types/Command";

const clearWorkspace: Command<{ ctx: Context; id: WorkspacePath }, void> = Command.create({
	path: "enterpriseCloud/clearWorkspace",

	middlewares: [new DesktopModeMiddleware()],

	async do({ ctx, id }) {
		const workspaceConfig = this._app.wm.getWorkspaceConfig(id);
		const gesCloudUrl = workspaceConfig?.config?.inner?.().enterpriseCloud?.url;

		const sourceDatas = this._app.rp.getSourceDatas(ctx, id);
		const enterpriseSource = getEnterpriseSourceData(sourceDatas, gesCloudUrl);

		if (enterpriseSource) {
			await this._commands.storage.removeSourceData.do({
				ctx,
				sourceName: getStorageNameByData(enterpriseSource),
			});
		}
		await this._commands.workspace.remove.do({ ctx, id });
		await this._commands.ai.server.removeAiData.do({ ctx, workspacePath: id });
	},
});

export default clearWorkspace;
