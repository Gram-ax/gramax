import { ResponseKind } from "@app/types/ResponseKind";
import assert from "assert";
import { Command } from "../../../types/Command";

const sessionAttachment: Command<{ sessionId: string; storagePath: string }, Buffer> = Command.create({
	path: "agent/session/attachment",

	kind: ResponseKind.file,

	async do({ sessionId, storagePath }) {
		const session = this._app.agentManager.sessions.get(sessionId);
		assert(session, "agent/session/attachment: session_not_found");
		const attachment = await this._app.agentManager.attachments.read(sessionId, storagePath);
		assert(attachment, "agent/session/attachment: attachment_not_found");
		const { bytes } = attachment;
		return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	},

	params(_ctx, q) {
		return { sessionId: String(q.sessionId ?? ""), storagePath: String(q.storagePath ?? "") };
	},
});

export default sessionAttachment;
