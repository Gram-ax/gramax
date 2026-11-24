import { ResponseKind } from "@app/types/ResponseKind";
import { getAgentMode } from "@ext/agent/core/agentMode";
import assert from "assert";
import { Command } from "../../../types/Command";

const sessionDeleteAttachment: Command<{ sessionId: string; storagePath: string }, { ok: true }> = Command.create({
	path: "agent/session/deleteAttachment",

	kind: ResponseKind.json,

	async do({ sessionId, storagePath }) {
		const session = this._app.agentManager.sessions.get(sessionId);
		assert(session, "agent/session/deleteAttachment: session_not_found");
		assert(getAgentMode() === "full", "agent/session/deleteAttachment: attachments_not_allowed");
		if (session.isAttachmentSent(storagePath)) return { ok: true as const };
		await this._app.agentManager.attachments.delete(sessionId, storagePath);
		return { ok: true as const };
	},

	params(_ctx, q) {
		return { sessionId: String(q.sessionId ?? ""), storagePath: String(q.storagePath ?? "") };
	},
});

export default sessionDeleteAttachment;
