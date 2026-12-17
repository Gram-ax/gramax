import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import { openFeedbackSession } from "@ext/enterprise/feedback/logic/feedbackSession";
import type { ArticleRatingState } from "@ext/enterprise/feedback/types";
import { span } from "@ext/loggers/opentelemetry";

const getRating: Command<{ ctx: Context; catalogName: string; articlePath: Path }, ArticleRatingState> = Command.create(
	{
		path: "enterprise/feedback/ratings/get",

		kind: ResponseKind.json,

		async do({ ctx, catalogName, articlePath }) {
			const session = await openFeedbackSession(this._app, ctx, catalogName, articlePath, "rating");
			if (session.kind !== "ready") return session;
			try {
				const rating = await session.api.getRating(session.article);
				if (!rating) return { kind: "off" };
				const { kind, explainUpTo, value } = rating;
				return { kind: "ready", rating: { kind, explainUpTo }, mine: value };
			} catch (error) {
				span()?.addEvent("failed", { error: String(error) });
				return { kind: "off" };
			}
		},

		params(ctx, q) {
			return { ctx, catalogName: q.catalogName, articlePath: new Path(q.articlePath) };
		},
	},
);

export default getRating;
