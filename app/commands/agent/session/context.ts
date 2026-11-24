import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import type { AgentSessionError } from "@ext/agent/core/session";
import { agentLlmConfig, type ChatCompletionMessage, OpenAiAgentLlmEventMapper } from "@ext/agent/llm";
import assert from "assert";
import { Command } from "../../../types/Command";

const sessionContext: Command<
	{ ctx: Context; sessionId: string },
	{ model: string; messages: ChatCompletionMessage[]; errors: AgentSessionError[] }
> = Command.create({
	path: "agent/session/context",

	kind: ResponseKind.json,

	async do({ ctx, sessionId }) {
		const session = this._app.agentManager.sessions.get(sessionId);
		assert(session, "agent/session/context: session_not_found");

		const mapper = new OpenAiAgentLlmEventMapper();
		const messages = await mapper.eventsToMessages(
			this._app,
			ctx,
			this._commands,
			session.events,
			session.openCatalogName ?? undefined,
		);

		return { model: session.lastUsedModel?.name ?? agentLlmConfig.model, messages, errors: session.errors };
	},

	params(ctx, q) {
		return { ctx, sessionId: String(q.sessionId ?? "") };
	},
});

export default sessionContext;
