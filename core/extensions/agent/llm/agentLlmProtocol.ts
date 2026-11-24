import type { LlmErrorPayload } from "./agentLlmChatError";
import type { AgentLlmMapper } from "./agentLlmMapper";
import type { AgentStreamHandler } from "./streamHandler/agentLlmStreamHandler";

export interface AgentLlmProtocol {
	createMapper(): AgentLlmMapper;
	createStreamHandler(): AgentStreamHandler;
	isBalanceExhausted(payload: LlmErrorPayload): boolean;
}
