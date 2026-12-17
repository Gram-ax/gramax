import { ResponseKind } from "@app/types/ResponseKind";
import type { RestoredAgentMessage } from "@ext/agent/core/session";
import assert from "assert";
import { Command } from "../../../../types/Command";

const messageQueueRemove: Command<
	{ sessionId: string; messageId: string; restore: boolean },
	{ ok: boolean; restored?: RestoredAgentMessage }
> = Command.create({
	path: "agent/message/queue/remove",

	kind: ResponseKind.json,

	async do({ sessionId, messageId, restore }) {
		const session = this._app.agentManager.sessions.get(sessionId);
		assert(session, "agent/message/queue/remove: session_not_found");
		const removed = session.removeQueued(messageId);
		if (!removed) return { ok: false };
		if (restore) {
			const { text, attachments, quote, useSkill, useSkillWorkspaceId } = removed;
			return {
				ok: true,
				restored: {
					text,
					attachments: attachments.map(({ handle, ...stored }) => stored),
					quote,
					useSkill,
					useSkillWorkspaceId,
				},
			};
		}
		for (const attachment of removed.attachments) {
			await this._app.agentManager.attachments.delete(sessionId, attachment.storagePath);
		}
		return { ok: true };
	},

	params(_ctx, q) {
		return {
			sessionId: String(q.sessionId ?? ""),
			messageId: String(q.messageId ?? ""),
			restore: q.restore === "true",
		};
	},
});

export default messageQueueRemove;
