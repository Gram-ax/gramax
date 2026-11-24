import type { ChatMessage } from "@ext/agent/components/types/chat";
import { isConnectionError } from "@ext/agent/components/utils/agentErrorMessages";
import { AgentErrorType } from "@ext/agent/core/agentError";

const RETRYABLE_ERROR_TYPES = new Set<AgentErrorType>([
	AgentErrorType.NetworkError,
	AgentErrorType.ServiceUnavailable,
	AgentErrorType.ModelOverloaded,
	AgentErrorType.RateLimited,
	AgentErrorType.EmptyResponse,
	AgentErrorType.Unexpected,
	AgentErrorType.SendFailed,
	AgentErrorType.SessionRestarted,
	AgentErrorType.MaxStepsExceeded,
]);

const PASSIVE_MESSAGE_KINDS = new Set<ChatMessage["kind"]>(["turn_duration", "context_compacted", "warning"]);

export const isRetryableError = (errorType: AgentErrorType, isGesCloud: boolean) =>
	RETRYABLE_ERROR_TYPES.has(errorType) || (isGesCloud && isConnectionError(errorType));

export const getRetryableErrorId = (messages: ChatMessage[], isGesCloud: boolean): string | null => {
	const last = messages.findLast((message) => !PASSIVE_MESSAGE_KINDS.has(message.kind));
	if (last?.kind !== "error") return null;
	return isRetryableError(last.errorType ?? AgentErrorType.Unexpected, isGesCloud) ? last.id : null;
};
