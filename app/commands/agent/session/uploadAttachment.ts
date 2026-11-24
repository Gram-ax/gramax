import { ResponseKind } from "@app/types/ResponseKind";
import { getAgentMode } from "@ext/agent/core/agentMode";
import type { StoredAttachment } from "@ext/agent/core/attachmentStore";
import assert from "assert";
import { Command } from "../../../types/Command";

const sessionUploadAttachment: Command<
	{ sessionId: string; name: string; mime: string; data: Buffer },
	StoredAttachment
> = Command.create({
	path: "agent/session/uploadAttachment",

	kind: ResponseKind.json,

	async do({ sessionId, name, mime, data }) {
		const session = this._app.agentManager.sessions.get(sessionId);
		assert(session, "agent/session/uploadAttachment: session_not_found");
		assert(getAgentMode() === "full", "agent/session/uploadAttachment: attachments_not_allowed");
		const [saved] = await this._app.agentManager.attachments.put(sessionId, [
			{ name, mime, size: data.byteLength, content: data },
		]);
		return saved;
	},

	params(_ctx, q, body: { data: Buffer }) {
		return {
			sessionId: String(q.sessionId ?? ""),
			name: String(q.name ?? ""),
			mime: String(q.mime ?? ""),
			data: body.data,
		};
	},
});

export default sessionUploadAttachment;
