import { isAnthropicBalanceExhausted, isOpenAiLikeBalanceExhausted } from "./agentLlmChatError";
import type { AiApiProtocol } from "./agentLlmModel";
import type { AgentLlmProtocol } from "./agentLlmProtocol";
import { AnthropicLlmEventMapper } from "./anthropic/agentLlmAnthropicEventMapper";
import { AnthropicAgentStreamHandler } from "./anthropic/agentLlmAnthropicStreamHandler";
import { OpenAiAgentLlmEventMapper } from "./openAi/agentLlmOpenAiEventMapper";
import { OpenAiAgentStreamHandler } from "./openAi/agentLlmOpenAiStreamHandler";
import { OpenAiResponsesLlmEventMapper } from "./openAiResponses/agentLlmOpenAiResponsesEventMapper";
import { OpenAiResponsesStreamHandler } from "./openAiResponses/agentLlmOpenAiResponsesStreamHandler";

export const AGENT_LLM_PROTOCOLS: Record<AiApiProtocol, AgentLlmProtocol> = {
	"openai-completions": {
		createMapper: () => new OpenAiAgentLlmEventMapper(),
		createStreamHandler: () => new OpenAiAgentStreamHandler(),
		isBalanceExhausted: isOpenAiLikeBalanceExhausted,
	},
	"openai-responses": {
		createMapper: () => new OpenAiResponsesLlmEventMapper(),
		createStreamHandler: () => new OpenAiResponsesStreamHandler(),
		isBalanceExhausted: isOpenAiLikeBalanceExhausted,
	},
	"anthropic-messages": {
		createMapper: () => new AnthropicLlmEventMapper(),
		createStreamHandler: () => new AnthropicAgentStreamHandler(),
		isBalanceExhausted: isAnthropicBalanceExhausted,
	},
};
