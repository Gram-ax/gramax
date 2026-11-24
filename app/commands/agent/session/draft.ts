import { ResponseKind } from "@app/types/ResponseKind";
import type { AgentDraftSnapshot } from "@ext/agent/components/types/chat";
import { Command } from "../../../types/Command";

const sessionDraft: Command<{ sessionId: string }, AgentDraftSnapshot | null> = Command.create({
	path: "agent/session/draft",

	kind: ResponseKind.json,

	async do({ sessionId }) {
		if (!this._app.agentManager.sessions.get(sessionId)) return null;
		return this._app.agentManager.sessions.loadDraft(sessionId);
	},

	params(_ctx, q) {
		return { sessionId: String(q.sessionId ?? "") };
	},
});

export default sessionDraft;
