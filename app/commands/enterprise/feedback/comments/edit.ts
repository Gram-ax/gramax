import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import { openFeedbackSession } from "@ext/enterprise/feedback/logic/feedbackSession";
import type { FeedbackWriteResult } from "@ext/enterprise/feedback/types";
import { span } from "@ext/loggers/opentelemetry";
import type { JSONContent } from "@tiptap/core";

const editComment: Command<
	{ ctx: Context; catalogName: string; articlePath: Path; body: Record<string, unknown> },
	FeedbackWriteResult
> = Command.create({
	path: "enterprise/feedback/comments/edit",

	kind: ResponseKind.json,

	async do({ ctx, catalogName, articlePath, body }) {
		const { id, content } = body;
		if (typeof id !== "string" || !Array.isArray(content)) return { success: false };
		const session = await openFeedbackSession(this._app, ctx, catalogName, articlePath, "comments");
		if (session.kind !== "ready") return { success: false };
		try {
			return await session.api.editComment(id, await session.markdown.write(content as JSONContent[]));
		} catch (error) {
			span()?.addEvent("failed", { error: String(error) });
			return { success: false };
		}
	},

	params(ctx, q, body) {
		return { ctx, catalogName: q.catalogName, articlePath: new Path(q.articlePath), body: body ?? {} };
	},
});

export default editComment;
