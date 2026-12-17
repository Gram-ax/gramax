import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import { openFeedbackSession } from "@ext/enterprise/feedback/logic/feedbackSession";
import { toDiscussion } from "@ext/enterprise/feedback/logic/toDiscussion";
import type { ArticleDiscussionState } from "@ext/enterprise/feedback/types";
import { span } from "@ext/loggers/opentelemetry";

const listComments: Command<{ ctx: Context; catalogName: string; articlePath: Path }, ArticleDiscussionState> =
	Command.create({
		path: "enterprise/feedback/comments/list",

		kind: ResponseKind.json,

		async do({ ctx, catalogName, articlePath }) {
			const session = await openFeedbackSession(this._app, ctx, catalogName, articlePath, "comments");
			if (session.kind !== "ready") return session;
			try {
				const listed = await session.api.listComments(session.article);
				if (!listed) return { kind: "off" };
				return {
					kind: "ready",
					threads: await toDiscussion(listed.threads, session.markdown.read),
					me: { name: listed.me.name, authorKey: listed.me.color },
					canMark: listed.canMark,
				};
			} catch (error) {
				span()?.addEvent("failed", { error: String(error) });
				return { kind: "off" };
			}
		},

		params(ctx, q) {
			return { ctx, catalogName: q.catalogName, articlePath: new Path(q.articlePath) };
		},
	});

export default listComments;
