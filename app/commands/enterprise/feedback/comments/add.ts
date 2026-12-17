import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import { openFeedbackSession } from "@ext/enterprise/feedback/logic/feedbackSession";
import type { FeedbackWriteResult, NewComment } from "@ext/enterprise/feedback/types";
import { span } from "@ext/loggers/opentelemetry";

const addComment: Command<
	{ ctx: Context; catalogName: string; articlePath: Path; body: Partial<NewComment> },
	FeedbackWriteResult
> = Command.create({
	path: "enterprise/feedback/comments/add",

	kind: ResponseKind.json,

	async do({ ctx, catalogName, articlePath, body: { content, quote, parentId, replyTo } }) {
		if (!Array.isArray(content)) return { success: false };
		const session = await openFeedbackSession(this._app, ctx, catalogName, articlePath, "comments");
		if (session.kind !== "ready") return { success: false };
		try {
			const text = await session.markdown.write(content);
			return await session.api.addComment(session.article, { text, quote, parentId, replyTo });
		} catch (error) {
			span()?.addEvent("failed", { error: String(error) });
			return { success: false };
		}
	},

	params(ctx, q, body) {
		return { ctx, catalogName: q.catalogName, articlePath: new Path(q.articlePath), body: body ?? {} };
	},
});

export default addComment;
