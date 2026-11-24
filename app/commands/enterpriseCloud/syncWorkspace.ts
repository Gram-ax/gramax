import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";
import { Command } from "../../types/Command";

export type SyncWorkspaceResult = "removed" | "tokenUpdated" | "unchanged";

const syncWorkspace: Command<{ ctx: Context }, SyncWorkspaceResult> = Command.create({
	path: "enterpriseCloud/syncWorkspace",

	kind: ResponseKind.json,

	async do({ ctx }) {
		if (!ctx.user.isLogged) return "unchanged";

		const workspace = this._app.wm.workspaces().find((workspace) => workspace.enterpriseCloud?.url);
		if (!workspace) return "unchanged";

		const sourceDatas = this._app.rp.getSourceDatas(ctx, workspace.path);
		const source = getEnterpriseSourceData(sourceDatas, workspace.enterpriseCloud.url);
		if (source?.userEmail?.toLowerCase() !== ctx.user.info.mail.toLowerCase()) {
			await this._commands.enterpriseCloud.clearWorkspace.do({ ctx, id: workspace.path });
			return "removed";
		}

		// The stored token dies with its server session (logout on another organization, expiry), while the cookie is renewed on sign-in.
		const userSettings = await new GesCloudApi(workspace.enterpriseCloud.url).getUserSettings();
		if (!userSettings?.source || userSettings.source.token === source.token) return "unchanged";

		this._app.rp.setSourceData(ctx, userSettings.source, workspace.path);
		return "tokenUpdated";
	},

	params(ctx) {
		return { ctx };
	},
});

export default syncWorkspace;
