import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import { type ClientSessionSnapshot, parseClientSessionSnapshot } from "@ext/agent/core/sessionStore";
import { type AgentLlmEndpoint, parseAgentLlmEndpoint } from "@ext/agent/llm";
import { Command } from "../../../types/Command";

const messageRetry: Command<
	{ ctx: Context; sessionId: string; endpoint: AgentLlmEndpoint; clientSession?: ClientSessionSnapshot },
	{ sessionId: string; error?: "session_not_found" }
> = Command.create({
	path: "agent/message/retry",

	kind: ResponseKind.json,

	async do({ ctx, sessionId, endpoint, clientSession }) {
		const session = await this._app.agentManager.sessions.getOrRestore(sessionId, clientSession);
		if (!session) return { sessionId, error: "session_not_found" };

		const llmClient = await this._app.agentManager.prepareSessionLlmClient(session, endpoint);
		await session.retryLastTurn(llmClient, this._app, ctx, this._commands);

		return { sessionId };
	},

	params(ctx, _q, body) {
		const b = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
		const sessionId = String(b.sessionId ?? "");
		return {
			ctx,
			sessionId,
			clientSession: parseClientSessionSnapshot(sessionId, b.clientSession),
			endpoint: parseAgentLlmEndpoint(b.endpoint),
		};
	},
});

export default messageRetry;
