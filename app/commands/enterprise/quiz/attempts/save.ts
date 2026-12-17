import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import ReloadConfirmMiddleware from "@core/Api/middleware/ReloadConfirmMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { CheckAnswer } from "@ext/markdown/elements/answer/types";
import { getQuizCommandContext } from "@ext/quiz/logic/getQuizCommandContext";
import type { QuizAttemptState } from "@ext/quiz/models/types";

const save: Command<
	{ ctx: Context; catalogName: string; articlePath: Path; attemptId: number; answers: CheckAnswer[] },
	QuizAttemptState
> = Command.create({
	path: "enterprise/quiz/attempts/save",
	kind: ResponseKind.json,
	middlewares: [new AuthorizeMiddleware(), new ReloadConfirmMiddleware()],
	async do({ ctx, catalogName, articlePath, attemptId, answers }) {
		const { api, token } = await getQuizCommandContext(this._app, ctx, catalogName, articlePath);
		return api.saveQuizAttempt(token, attemptId, answers);
	},
	params(ctx, q, body) {
		return {
			ctx,
			catalogName: q.catalogName,
			articlePath: new Path(q.articlePath),
			attemptId: body.attemptId,
			answers: body.answers,
		};
	},
});
export default save;
