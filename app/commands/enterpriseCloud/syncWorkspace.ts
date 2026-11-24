import type Application from "@app/types/Application";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";
import type GitLabSourceData from "@ext/git/core/model/GitLabSourceData.schema";
import { traced } from "@ext/loggers/opentelemetry";
import type { ClientWorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import { Command } from "../../types/Command";
import { applyCloudWorkspace } from "./applyCloudWorkspace";
import { returnDefaultWorkspaceCatalogs } from "./returnDefaultWorkspaceCatalogs";

export type SyncWorkspaceResult = "removed" | "tokenUpdated" | "workspaceUpdated" | "unchanged";

const syncCloudSettings = async (
	app: Application,
	ctx: Context,
	workspace: ClientWorkspaceConfig,
	source: GitLabSourceData,
): Promise<SyncWorkspaceResult> => {
	// The stored token dies with its server session (logout on another organization, expiry), while the cookie is renewed on sign-in.
	const { data: userSettings } = await new GesCloudApi(workspace.enterpriseCloud.url).getUserSettings();
	if (!userSettings?.source) return "unchanged";
	const tokenUpdated = userSettings.source.token !== source.token;
	if (tokenUpdated) app.rp.setSourceData(ctx, userSettings.source, workspace.path);
	const remote = userSettings.workspace;
	if (!remote) return tokenUpdated ? "tokenUpdated" : "unchanged";
	const apply = () => traced("cloud-workspace-apply", () => applyCloudWorkspace(app, workspace.path, remote));
	if (!tokenUpdated) return (await apply()) ? "workspaceUpdated" : "unchanged";
	// The token is already stored: the client must reload it even if the layout fails to apply.
	return (await apply().catch(() => false)) ? "workspaceUpdated" : "tokenUpdated";
};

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

		const catalogsReturned = await returnDefaultWorkspaceCatalogs(this._app, workspace);
		const result = await syncCloudSettings(this._app, ctx, workspace, source);
		return catalogsReturned ? "workspaceUpdated" : result;
	},

	params(ctx) {
		return { ctx };
	},
});

export default syncWorkspace;
