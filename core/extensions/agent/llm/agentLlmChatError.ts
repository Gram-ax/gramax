import { getExecutingEnvironment } from "@app/resolveModule/env";
import { AgentError, AgentErrorType } from "../core/agentError";
import type { AgentLlmEndpoint } from "./agentLlmEndpoint";
import type { AgentLlmProtocol } from "./agentLlmProtocol";

export interface LlmProviderError {
	message?: string;
	type?: string;
	code?: string;
}

export interface LlmErrorPayload {
	error?: string | LlmProviderError;
}

const ANTHROPIC_BALANCE_EXHAUSTED_MESSAGE_PATTERN = /credit balance is too low/i;
const OPENAI_LIKE_BALANCE_EXHAUSTED_CODES = new Set(["credit_balance_exhausted", "insufficient_quota"]);
const OPENAI_LIKE_BALANCE_EXHAUSTED_TYPES = new Set(["insufficient_quota"]);
const OPENAI_LIKE_BALANCE_EXHAUSTED_MESSAGE_PATTERN = /insufficient balance/i;

const SERVER_ERROR_TYPES: Partial<Record<string, AgentErrorType>> = {
	ai_not_configured: AgentErrorType.AiNotConfigured,
	ai_proxy_failed: AgentErrorType.ServiceUnavailable,
	ai_upstream_auth_failed: AgentErrorType.UpstreamRejected,
	ai_editor_role_required: AgentErrorType.Forbidden,
	ai_agent_access_denied: AgentErrorType.AccessDenied,
	ai_access_restricted: AgentErrorType.AccessRestricted,
	ai_balance_empty: AgentErrorType.BalanceEmpty,
	ai_access_check_failed: AgentErrorType.ServiceUnavailable,
	ai_subscription_not_found: AgentErrorType.ServiceUnavailable,
	ai_wallet_currency_unsupported: AgentErrorType.ServiceUnavailable,
};

const PROVIDER_ERROR_KINDS: [Set<string>, AgentErrorType][] = [
	[new Set(["rate_limit_error", "rate_limit_exceeded"]), AgentErrorType.RateLimited],
	[new Set(["overloaded_error"]), AgentErrorType.ModelOverloaded],
	[new Set(["api_error", "server_error"]), AgentErrorType.ServiceUnavailable],
];

const providerError = (payload: LlmErrorPayload) => (typeof payload.error === "string" ? undefined : payload.error);

const serverErrorCode = (payload: LlmErrorPayload) =>
	typeof payload.error === "string" ? payload.error : payload.error?.code;

export function isAnthropicBalanceExhausted(payload: LlmErrorPayload): boolean {
	const message = providerError(payload)?.message;
	return !!message && ANTHROPIC_BALANCE_EXHAUSTED_MESSAGE_PATTERN.test(message);
}

export function isOpenAiLikeBalanceExhausted(payload: LlmErrorPayload): boolean {
	const error = providerError(payload);
	if (!error) return false;
	if (error.code && OPENAI_LIKE_BALANCE_EXHAUSTED_CODES.has(error.code)) return true;
	if (error.type && OPENAI_LIKE_BALANCE_EXHAUSTED_TYPES.has(error.type)) return true;
	return !!error.message && OPENAI_LIKE_BALANCE_EXHAUSTED_MESSAGE_PATTERN.test(error.message);
}

export function resolveProviderErrorType(error: LlmProviderError | undefined): AgentErrorType | undefined {
	if (!error) return undefined;
	const kinds = [error.code, error.type].filter((kind): kind is string => !!kind);
	return PROVIDER_ERROR_KINDS.find(([known]) => kinds.some((kind) => known.has(kind)))?.[1];
}

const resolveStatusErrorType = (status: number, isServerEndpoint: boolean): AgentErrorType => {
	if (status === 401 && getExecutingEnvironment() === "docportal") return AgentErrorType.UpstreamRejected;
	if (status === 401) return isServerEndpoint ? AgentErrorType.SessionExpired : AgentErrorType.Unauthorized;
	if (status === 402) return AgentErrorType.BalanceExhausted;
	if (status === 403 && isServerEndpoint) return AgentErrorType.Forbidden;
	if (status === 404) return AgentErrorType.UpstreamRejected;
	if (status === 429) return AgentErrorType.RateLimited;
	if (status === 529) return AgentErrorType.ModelOverloaded;
	if (status >= 500) return AgentErrorType.ServiceUnavailable;
	return AgentErrorType.Unexpected;
};

export function resolveLlmErrorType(
	protocol: AgentLlmProtocol,
	endpointKind: AgentLlmEndpoint["kind"],
	status: number,
	payload: LlmErrorPayload,
): AgentErrorType {
	const isServerEndpoint = endpointKind !== "direct";
	const serverErrorType = isServerEndpoint ? SERVER_ERROR_TYPES[serverErrorCode(payload) ?? ""] : undefined;
	if (serverErrorType) return serverErrorType;
	if (protocol.isBalanceExhausted(payload)) return AgentErrorType.BalanceExhausted;

	const providerErrorType = resolveProviderErrorType(providerError(payload));
	if (providerErrorType) return providerErrorType;

	return resolveStatusErrorType(status, isServerEndpoint);
}

export async function buildLlmResponseError(
	response: Response,
	protocol: AgentLlmProtocol,
	endpointKind: AgentLlmEndpoint["kind"],
): Promise<AgentError> {
	const bodyText = await response.text().catch(() => "");

	let payload: LlmErrorPayload = {};
	let message = bodyText || response.statusText;
	if (bodyText) {
		try {
			payload = JSON.parse(bodyText) as LlmErrorPayload;
			message = typeof payload.error === "string" ? payload.error : (payload.error?.message ?? bodyText);
		} catch {}
	}

	return new AgentError(
		resolveLlmErrorType(protocol, endpointKind, response.status, payload),
		message,
		response.status,
	);
}

export const buildLlmStreamError = (
	error: LlmProviderError | undefined,
	fallbackMessage: string,
	isBalanceExhausted: (payload: LlmErrorPayload) => boolean,
): AgentError => {
	const errorType =
		error && isBalanceExhausted({ error })
			? AgentErrorType.BalanceExhausted
			: (resolveProviderErrorType(error) ?? AgentErrorType.Unexpected);
	return new AgentError(errorType, error?.message || fallbackMessage);
};

export const isRetryableLlmResponse = (status: number, error: AgentError): boolean =>
	status >= 500 && error.errorType !== AgentErrorType.AiNotConfigured;
