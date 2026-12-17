import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";
import type { PluginsListResult } from "@plugins/core/PluginsAsset";

export type GetPluginsResponse = PluginsListResult;

const getPlugins: Command<{ workspacePath?: WorkspacePath }, GetPluginsResponse> = Command.create({
	path: "workspace/assets/plugin/getAll",

	kind: ResponseKind.json,

	async do({ workspacePath }) {
		const assets = this._app.wm.getWorkspaceAssets(workspacePath);
		return assets ? assets.getPlugins() : { plugins: [], errors: [] };
	},

	params(_ctx, q) {
		return { workspacePath: q.path };
	},
});

export default getPlugins;
