import { ResponseKind } from "@app/types/ResponseKind";
import { getAgentMode } from "@ext/agent/core/agentMode";
import type { StoredAttachment } from "@ext/agent/core/attachmentStore";
import { span } from "@ext/loggers/opentelemetry";
import assert from "assert";
import { Command } from "../../../types/Command";

const sessionMoveAttachments: Command<
	{ fromSessionId: string; toSessionId: string; attachments: StoredAttachment[] },
	{ attachments: StoredAttachment[]; failed: StoredAttachment[] }
> = Command.create({
	path: "agent/session/moveAttachments",

	kind: ResponseKind.json,

	async do({ fromSessionId, toSessionId, attachments }) {
		const { sessions, attachments: attachmentStore } = this._app.agentManager;
		const fromSession = sessions.get(fromSessionId);
		const toSession = sessions.get(toSessionId);
		assert(fromSession && toSession, "agent/session/moveAttachments: session_not_found");
		assert(getAgentMode() === "full", "agent/session/moveAttachments: attachments_not_allowed");
		if (!attachments.length || fromSessionId === toSessionId) return { attachments, failed: [] };

		const moved: StoredAttachment[] = [];
		const failed: StoredAttachment[] = [];
		for (const attachment of attachments) {
			if (!attachment?.storagePath) {
				if (attachment) failed.push(attachment);
				continue;
			}
			const keepSource = fromSession.isAttachmentSent(attachment.storagePath);
			const next = await attachmentStore
				.transfer(fromSessionId, toSessionId, attachment, keepSource)
				.catch((error) => {
					span()?.addEvent("move-attachment-failed", {
						fromSessionId,
						toSessionId,
						storagePath: attachment.storagePath,
						error: error instanceof Error ? error.message : String(error),
					});
					return null;
				});
			if (next) moved.push(next);
			else failed.push(attachment);
		}

		return { attachments: moved, failed };
	},

	params(_ctx, _q, body) {
		const payload = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
		return {
			fromSessionId: String(payload.fromSessionId ?? ""),
			toSessionId: String(payload.toSessionId ?? ""),
			attachments: Array.isArray(payload.attachments) ? (payload.attachments as StoredAttachment[]) : [],
		};
	},
});

export default sessionMoveAttachments;
