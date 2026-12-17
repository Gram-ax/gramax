import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { AuthorizeMiddleware } from "@core/Api/middleware/AuthorizeMiddleware";
import type Context from "@core/Context/Context";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import EnterpriseUser from "@ext/enterprise/EnterpriseUser";
import { getGesUserToken } from "@ext/enterprise/utils/getGesUserToken";
import { span } from "@ext/loggers/opentelemetry";
import type { QuizUser } from "@ext/markdown/elements/answer/types";

const skip = (reason: string): QuizUser[] => {
	span()?.addEvent("skipped", { reason });
	return [];
};

const search: Command<{ ctx: Context; query: string }, QuizUser[]> = Command.create({
	path: "enterprise/quiz/users/search",

	kind: ResponseKind.json,

	middlewares: [new AuthorizeMiddleware()],

	async do({ ctx, query }) {
		const workspace = this._app.wm.current();
		const config = await workspace.config();
		const gesUrl = config.enterprise?.gesUrl;
		if (!gesUrl) return skip("no-ges");
		if (!config.enterprise?.modules?.quiz) return skip("quiz-disabled");
		if (ctx.user instanceof EnterpriseUser && ctx.user.isGuest) return skip("guest");

		const token = getGesUserToken(ctx, this._app.rp.getSourceDatas(ctx, workspace.path()), gesUrl);
		if (!token) return skip("no-token");

		return await new EnterpriseApi(gesUrl).searchQuizUsers(token, query);
	},

	params(ctx, q) {
		return { ctx, query: q.query ?? "" };
	},
});

export default search;
