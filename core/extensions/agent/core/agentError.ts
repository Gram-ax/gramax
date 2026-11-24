import DefaultError from "@ext/errorHandlers/logic/DefaultError";

export enum AgentErrorType {
	Unauthorized = "unauthorized",
	SessionExpired = "session_expired",
	Forbidden = "forbidden",
	AiNotConfigured = "ai_not_configured",
	UpstreamRejected = "upstream_rejected",
	AccessDenied = "access_denied",
	AccessRestricted = "access_restricted",
	BalanceEmpty = "balance_empty",
	BalanceExhausted = "balance_exhausted",
	RateLimited = "rate_limited",
	ModelOverloaded = "model_overloaded",
	ServiceUnavailable = "service_unavailable",
	EmptyResponse = "empty_response",
	MaxStepsExceeded = "max_steps_exceeded",
	NetworkError = "network_error",
	SendFailed = "send_failed",
	SessionRestarted = "session_restarted",
	Unexpected = "unexpected",
}

export enum AgentWarningType {
	CacheHitZero = "cache_hit_zero",
}

export class AgentError extends DefaultError {
	readonly errorType: AgentErrorType;
	readonly status?: number;

	constructor(errorType: AgentErrorType, message: string, status?: number) {
		super(message, undefined, { errorType });
		this.name = "AgentError";
		this.errorType = errorType;
		this.status = status;
	}
}

export function isAgentError(error: unknown): error is AgentError {
	return error instanceof AgentError;
}
