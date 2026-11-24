import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import { getGesUserToken } from "@ext/enterprise/utils/getGesUserToken";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";

const existTest: Command<{ ctx: Context; workspaceId: WorkspacePath; testId: number }, boolean> = Command.create({
	path: "enterprise/quiz/test/exist",

	kind: ResponseKind.json,

	async do({ ctx, workspaceId, testId }) {
		const { wm } = this._app;
		const workspaceConfig = wm.getWorkspaceConfig(workspaceId);
		const gesUrl = workspaceConfig.config.inner().enterprise?.gesUrl;
		const sourceDatas = this._app.rp.getSourceDatas(ctx, workspaceId);
		const token = getGesUserToken(ctx, sourceDatas, gesUrl);

		if (!gesUrl || !token) return;

		return await new EnterpriseApi(gesUrl).existsQuizTest(token, testId);
	},

	params(ctx, q) {
		const { workspaceId } = q;
		const testId = Number(q.testId);
		return { ctx, workspaceId, testId };
	},
});

export default existTest;
