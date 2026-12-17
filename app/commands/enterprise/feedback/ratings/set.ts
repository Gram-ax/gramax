import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import { isRatingValue, REASON_MAX_LENGTH } from "@ext/enterprise/feedback/logic/articleRating";
import { openFeedbackSession } from "@ext/enterprise/feedback/logic/feedbackSession";
import type { FeedbackWriteResult } from "@ext/enterprise/feedback/types";
import { span } from "@ext/loggers/opentelemetry";

const isReason = (value: unknown): value is string | undefined =>
	value === undefined || (typeof value === "string" && value.length <= REASON_MAX_LENGTH);

const setRating: Command<
	{ ctx: Context; catalogName: string; articlePath: Path; value: unknown; reason: unknown },
	FeedbackWriteResult
> = Command.create({
	path: "enterprise/feedback/ratings/set",

	kind: ResponseKind.json,

	async do({ ctx, catalogName, articlePath, value, reason }) {
		if (!isRatingValue(value) || !isReason(reason)) return { success: false };
		const session = await openFeedbackSession(this._app, ctx, catalogName, articlePath, "rating");
		if (session.kind !== "ready") return { success: false };
		try {
			return await session.api.setRating(session.article, value, reason);
		} catch (error) {
			span()?.addEvent("failed", { error: String(error) });
			return { success: false };
		}
	},

	params(ctx, q, body) {
		return {
			ctx,
			catalogName: q.catalogName,
			articlePath: new Path(q.articlePath),
			value: body?.value,
			reason: body?.reason,
		};
	},
});

export default setRating;
