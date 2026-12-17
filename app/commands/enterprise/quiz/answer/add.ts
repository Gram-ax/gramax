import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import type { QuizAnswerCreate } from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import EnterpriseApi, { type QuizAnswerSaveStatus } from "@ext/enterprise/EnterpriseApi";
import { getGesUserToken } from "@ext/enterprise/utils/getGesUserToken";
import { QuizRequestError } from "@ext/quiz/logic/QuizRequestError";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";

const addAnswer: Command<{ ctx: Context; workspaceId: WorkspacePath; answer: QuizAnswerCreate }, QuizAnswerSaveStatus> =
	Command.create({
		path: "enterprise/quiz/answer/add",

		kind: ResponseKind.json,

		async do({ ctx, workspaceId, answer }) {
			const { wm } = this._app;
			const workspaceConfig = wm.getWorkspaceConfig(workspaceId);
			const gesUrl = workspaceConfig.config.inner().enterprise?.gesUrl;
			const sourceDatas = this._app.rp.getSourceDatas(ctx, workspaceId);
			const token = getGesUserToken(ctx, sourceDatas, gesUrl);

			if (!gesUrl || !token) throw new QuizRequestError("not-configured");

			return await new EnterpriseApi(gesUrl).addQuizAnswer(token, answer);
		},

		params(ctx, q, body) {
			const { workspaceId } = q;
			return { ctx, workspaceId, answer: body };
		},
	});

export default addAnswer;
