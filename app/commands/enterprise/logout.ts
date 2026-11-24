import { getExecutingEnvironment } from "@app/resolveModule/env";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import EnterpriseUser from "@ext/enterprise/EnterpriseUser";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";
import getStorageNameByData from "@ext/storage/logic/utils/getStorageNameByData";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";
import { Command } from "../../types/Command";

const logout: Command<{ ctx: Context; id: WorkspacePath }, void> = Command.create({
	path: "enterprise/logout",

	kind: ResponseKind.json,

	middlewares: [new DesktopModeMiddleware()],

	async do({ ctx, id }) {
		const workspaceConfig = this._app.wm.getWorkspaceConfig(id);
		const gesUrl = workspaceConfig?.config?.inner?.().enterprise?.gesUrl;
		const activeGesUrl = this._app.em.getConfig().gesUrl;

		if (!gesUrl || !activeGesUrl || gesUrl !== activeGesUrl) return;

		const am = this._app.amp.current();
		const sourceDatas = this._app.rp.getSourceDatas(ctx, id);
		const enterpriseSource = getEnterpriseSourceData(sourceDatas, gesUrl);

		// A sign-in that broke while saving the source left its token only in the user cookie.
		const token = enterpriseSource?.token || (ctx.user instanceof EnterpriseUser ? ctx.user.token : undefined);
		if (token) await new EnterpriseApi(gesUrl).logout(token);

		const isTauri = getExecutingEnvironment() === "tauri";
		if (enterpriseSource) {
			await this._commands.storage.removeSourceData.do({
				ctx,
				sourceName: getStorageNameByData(enterpriseSource),
			});
		}
		if (isTauri) {
			await this._commands.workspace.remove.do({ ctx, id });
			await this._app.em.clearGesUrl();
		}

		await this._commands.ai.server.removeAiData.do({ ctx, workspacePath: id });
		await am.logout(ctx.cookie);
	},

	params(ctx, q) {
		return { ctx, id: q.id };
	},
});

export default logout;
