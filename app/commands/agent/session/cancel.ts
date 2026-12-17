import { ResponseKind } from "@app/types/ResponseKind";
import type { RestoredAgentMessage } from "@ext/agent/core/session";
import assert from "assert";
import { Command } from "../../../types/Command";

const sessionCancel: Command<
	{ sessionId: string },
	{ ok: true; cancelled: boolean; restored: RestoredAgentMessage[] }
> = Command.create({
	path: "agent/session/cancel",

	kind: ResponseKind.json,

	async do({ sessionId }) {
		const session = this._app.agentManager.sessions.get(sessionId);
		assert(session, "agent/session/cancel: session_not_found");
		const restored = session.takeQueue().map(({ text, attachments, quote, useSkill, useSkillWorkspaceId }) => ({
			text,
			attachments: attachments.map(({ handle, ...stored }) => stored),
			quote,
			useSkill,
			useSkillWorkspaceId,
		}));
		const cancelled = await this._app.agentManager.sessions.cancel(sessionId);
		return { ok: true as const, cancelled, restored };
	},

	params(_ctx, q) {
		return { sessionId: String(q.sessionId ?? "") };
	},
});

export default sessionCancel;
