import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import { openFeedbackSession } from "@ext/enterprise/feedback/logic/feedbackSession";
import type { FeedbackWriteResult } from "@ext/enterprise/feedback/types";
import { span } from "@ext/loggers/opentelemetry";

const deleteComment: Command<
	{ ctx: Context; catalogName: string; articlePath: Path; id: unknown },
	FeedbackWriteResult
> = Command.create({
	path: "enterprise/feedback/comments/delete",

	kind: ResponseKind.json,

	async do({ ctx, catalogName, articlePath, id }) {
		if (typeof id !== "string") return { success: false };
		const session = await openFeedbackSession(this._app, ctx, catalogName, articlePath, "comments");
		if (session.kind !== "ready") return { success: false };
		try {
			return await session.api.deleteComment(id);
		} catch (error) {
			span()?.addEvent("failed", { error: String(error) });
			return { success: false };
		}
	},

	params(ctx, q, body) {
		return { ctx, catalogName: q.catalogName, articlePath: new Path(q.articlePath), id: body?.id };
	},
});

export default deleteComment;
