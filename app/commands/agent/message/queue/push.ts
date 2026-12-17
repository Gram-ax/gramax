import { ResponseKind } from "@app/types/ResponseKind";
import assert from "assert";
import { Command } from "../../../../types/Command";

const messageQueuePush: Command<{ sessionId: string; messageId: string }, { ok: boolean }> = Command.create({
	path: "agent/message/queue/push",

	kind: ResponseKind.json,

	async do({ sessionId, messageId }) {
		const session = this._app.agentManager.sessions.get(sessionId);
		assert(session, "agent/message/queue/push: session_not_found");
		return { ok: session.pushQueued(messageId) };
	},

	params(_ctx, q) {
		return { sessionId: String(q.sessionId ?? ""), messageId: String(q.messageId ?? "") };
	},
});

export default messageQueuePush;
