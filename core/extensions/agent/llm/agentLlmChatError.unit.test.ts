/**
 * @jest-environment node
 */
jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: jest.fn(() => "tauri"),
}));

const getExecutingEnvironment: jest.Mock = jest.requireMock("@app/resolveModule/env").getExecutingEnvironment;

import { AgentError, AgentErrorType } from "../core/agentError";
import {
	buildLlmResponseError,
	buildLlmStreamError,
	isAnthropicBalanceExhausted,
	isOpenAiLikeBalanceExhausted,
	isRetryableLlmResponse,
	resolveLlmErrorType,
} from "./agentLlmChatError";
import { AGENT_LLM_PROTOCOLS } from "./agentLlmProtocols";

const OPENAI_COMPLETIONS = AGENT_LLM_PROTOCOLS["openai-completions"];
const OPENAI_RESPONSES = AGENT_LLM_PROTOCOLS["openai-responses"];
const ANTHROPIC_MESSAGES = AGENT_LLM_PROTOCOLS["anthropic-messages"];

const OPENAI_INSUFFICIENT_QUOTA_BODY = {
	error: {
		message:
			"You have no credits remaining. Add credits to continue using the API at https://platform.openai.com/settings/organization/billing/.",
		type: "insufficient_quota",
		param: null,
		code: "credit_balance_exhausted",
	},
};

const ANTHROPIC_LOW_BALANCE_BODY = {
	type: "error",
	error: {
		type: "invalid_request_error",
		message: "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing.",
	},
};

const DEEPSEEK_INSUFFICIENT_BALANCE_BODY = {
	error: { message: "Insufficient Balance", type: "unknown_error", param: null, code: "invalid_request_error" },
};

describe("isOpenAiLikeBalanceExhausted", () => {
	test("matches OpenAI's insufficient_quota response", () => {
		expect(isOpenAiLikeBalanceExhausted(OPENAI_INSUFFICIENT_QUOTA_BODY)).toBe(true);
	});

	test("matches an error with code insufficient_quota and no type", () => {
		expect(isOpenAiLikeBalanceExhausted({ error: { code: "insufficient_quota", message: "Quota exceeded" } })).toBe(
			true,
		);
	});

	test("matches DeepSeek's Insufficient Balance response", () => {
		expect(isOpenAiLikeBalanceExhausted(DEEPSEEK_INSUFFICIENT_BALANCE_BODY)).toBe(true);
	});

	test("does not match Anthropic's generic invalid_request_error body", () => {
		expect(isOpenAiLikeBalanceExhausted(ANTHROPIC_LOW_BALANCE_BODY)).toBe(false);
	});

	test("does not match an unrelated error", () => {
		expect(
			isOpenAiLikeBalanceExhausted({ error: { message: "Rate limit exceeded", type: "rate_limit_error" } }),
		).toBe(false);
	});

	test("does not match a missing error field", () => {
		expect(isOpenAiLikeBalanceExhausted({})).toBe(false);
	});
});

describe("isAnthropicBalanceExhausted", () => {
	test("matches Anthropic's low credit balance response", () => {
		expect(isAnthropicBalanceExhausted(ANTHROPIC_LOW_BALANCE_BODY)).toBe(true);
	});

	test("does not match OpenAI's insufficient_quota response despite the same failure class", () => {
		expect(isAnthropicBalanceExhausted(OPENAI_INSUFFICIENT_QUOTA_BODY)).toBe(false);
	});

	test("does not match Anthropic's other invalid_request_error cases", () => {
		expect(
			isAnthropicBalanceExhausted({ error: { type: "invalid_request_error", message: "Field is required" } }),
		).toBe(false);
	});
});

describe("resolveLlmErrorType", () => {
	test("classifies an OpenAI-like model's insufficient_quota body as BalanceExhausted", () => {
		expect(resolveLlmErrorType(OPENAI_COMPLETIONS, "direct", 429, OPENAI_INSUFFICIENT_QUOTA_BODY)).toBe(
			AgentErrorType.BalanceExhausted,
		);
	});

	test("classifies a DeepSeek (openai-like) 402 body as BalanceExhausted", () => {
		expect(resolveLlmErrorType(OPENAI_COMPLETIONS, "direct", 402, DEEPSEEK_INSUFFICIENT_BALANCE_BODY)).toBe(
			AgentErrorType.BalanceExhausted,
		);
	});

	test("classifies an OpenAI responses insufficient_quota body as BalanceExhausted", () => {
		expect(resolveLlmErrorType(OPENAI_RESPONSES, "direct", 429, OPENAI_INSUFFICIENT_QUOTA_BODY)).toBe(
			AgentErrorType.BalanceExhausted,
		);
	});

	test("classifies an Anthropic low-balance body as BalanceExhausted", () => {
		expect(resolveLlmErrorType(ANTHROPIC_MESSAGES, "direct", 400, ANTHROPIC_LOW_BALANCE_BODY)).toBe(
			AgentErrorType.BalanceExhausted,
		);
	});

	test("does not classify an OpenAI-shaped body as BalanceExhausted for the anthropic protocol", () => {
		expect(resolveLlmErrorType(ANTHROPIC_MESSAGES, "direct", 429, OPENAI_INSUFFICIENT_QUOTA_BODY)).toBe(
			AgentErrorType.RateLimited,
		);
	});

	test("falls back to Unauthorized on a plain 401", () => {
		expect(resolveLlmErrorType(OPENAI_COMPLETIONS, "direct", 401, {})).toBe(AgentErrorType.Unauthorized);
	});

	test("falls back to BalanceExhausted on a 402 that isn't a balance signature", () => {
		expect(resolveLlmErrorType(OPENAI_COMPLETIONS, "direct", 402, { error: { message: "Card declined" } })).toBe(
			AgentErrorType.BalanceExhausted,
		);
	});

	test("classifies a bare 5xx as ServiceUnavailable", () => {
		expect(resolveLlmErrorType(OPENAI_COMPLETIONS, "direct", 500, {})).toBe(AgentErrorType.ServiceUnavailable);
	});

	test.each([
		[403, "ai_editor_role_required", AgentErrorType.Forbidden],
		[401, "ai_upstream_auth_failed", AgentErrorType.UpstreamRejected],
		[403, "ai_upstream_auth_failed", AgentErrorType.UpstreamRejected],
		[403, "ai_agent_access_denied", AgentErrorType.AccessDenied],
		[403, "ai_access_restricted", AgentErrorType.AccessRestricted],
		[402, "ai_balance_empty", AgentErrorType.BalanceEmpty],
		[400, "ai_model_not_supported", AgentErrorType.Unexpected],
		[400, "ai_reasoning_effort_invalid", AgentErrorType.Unexpected],
		[500, "ai_access_check_failed", AgentErrorType.ServiceUnavailable],
	])("classifies the GES %i %s code", (status, code, expected) => {
		expect(resolveLlmErrorType(OPENAI_COMPLETIONS, "enterprise", status, { error: { code, message: "m" } })).toBe(
			expected,
		);
	});

	test.each([
		[503, "ai_not_configured", AgentErrorType.AiNotConfigured],
		[502, "ai_proxy_failed", AgentErrorType.ServiceUnavailable],
	])("classifies the GES %i %s string code", (status, code, expected) => {
		expect(resolveLlmErrorType(OPENAI_COMPLETIONS, "enterpriseCloud", status, { error: code })).toBe(expected);
	});

	test("ignores GES codes for a direct endpoint", () => {
		expect(
			resolveLlmErrorType(OPENAI_COMPLETIONS, "direct", 403, { error: { code: "ai_editor_role_required" } }),
		).toBe(AgentErrorType.Unexpected);
	});

	test.each([
		["enterprise", AgentErrorType.SessionExpired],
		["direct", AgentErrorType.Unauthorized],
	] as const)("classifies a bare 401 for the %s endpoint", (kind, expected) => {
		expect(resolveLlmErrorType(OPENAI_COMPLETIONS, kind, 401, {})).toBe(expected);
	});

	test("classifies a bare 401 on the docportal as a rejected upstream, not an expired session", () => {
		getExecutingEnvironment.mockReturnValueOnce("docportal");
		expect(resolveLlmErrorType(OPENAI_COMPLETIONS, "enterprise", 401, {})).toBe(AgentErrorType.UpstreamRejected);
	});

	test.each([
		["enterprise", AgentErrorType.Forbidden],
		["direct", AgentErrorType.Unexpected],
	] as const)("classifies a bare 403 for the %s endpoint", (kind, expected) => {
		expect(resolveLlmErrorType(OPENAI_COMPLETIONS, kind, 403, {})).toBe(expected);
	});

	test("classifies gx-ai-search's unknown model response as Unexpected", () => {
		expect(
			resolveLlmErrorType(OPENAI_COMPLETIONS, "enterprise", 400, { error: { message: "Invalid model" } }),
		).toBe(AgentErrorType.Unexpected);
	});

	test.each([
		[
			"OpenAI context_length_exceeded",
			400,
			{ error: { code: "context_length_exceeded", message: "too long" } },
			AgentErrorType.Unexpected,
		],
		[
			"Anthropic prompt is too long",
			400,
			{ error: { type: "invalid_request_error", message: "prompt is too long: 210000 tokens > 200000 maximum" } },
			AgentErrorType.Unexpected,
		],
		[
			"DeepSeek maximum context length",
			400,
			{ error: { message: "This model's maximum context length is 65536 tokens." } },
			AgentErrorType.Unexpected,
		],
		["Anthropic rate_limit_error", 429, { error: { type: "rate_limit_error" } }, AgentErrorType.RateLimited],
		["a bare 429", 429, {}, AgentErrorType.RateLimited],
		["Anthropic overloaded_error", 529, { error: { type: "overloaded_error" } }, AgentErrorType.ModelOverloaded],
		["OpenAI model_not_found", 404, { error: { code: "model_not_found" } }, AgentErrorType.UpstreamRejected],
		["a provider 404 for a wrong path", 404, { error: { message: "Not Found" } }, AgentErrorType.UpstreamRejected],
		["a bare 413", 413, {}, AgentErrorType.Unexpected],
		["an unknown 400", 400, { error: { message: "bad" } }, AgentErrorType.Unexpected],
	])("classifies %s", (_name, status, payload, expected) => {
		expect(resolveLlmErrorType(OPENAI_COMPLETIONS, "enterprise", status, payload)).toBe(expected);
	});
});

describe("buildLlmStreamError", () => {
	test("classifies a mid-stream OpenAI balance-exhausted error", () => {
		const error = buildLlmStreamError(
			OPENAI_INSUFFICIENT_QUOTA_BODY.error,
			"fallback",
			isOpenAiLikeBalanceExhausted,
		);

		expect(error.errorType).toBe(AgentErrorType.BalanceExhausted);
		expect(error.message).toBe(OPENAI_INSUFFICIENT_QUOTA_BODY.error.message);
	});

	test("classifies a mid-stream Anthropic low credit balance error", () => {
		const error = buildLlmStreamError(ANTHROPIC_LOW_BALANCE_BODY.error, "fallback", isAnthropicBalanceExhausted);

		expect(error.errorType).toBe(AgentErrorType.BalanceExhausted);
		expect(error.message).toBe(ANTHROPIC_LOW_BALANCE_BODY.error.message);
	});

	test("does not classify an OpenAI-shaped balance error as BalanceExhausted for Anthropic", () => {
		const error = buildLlmStreamError(
			OPENAI_INSUFFICIENT_QUOTA_BODY.error,
			"fallback",
			isAnthropicBalanceExhausted,
		);

		expect(error.errorType).toBe(AgentErrorType.Unexpected);
		expect(error.message).toBe(OPENAI_INSUFFICIENT_QUOTA_BODY.error.message);
	});

	test("classifies a mid-stream Anthropic overloaded_error", () => {
		const error = buildLlmStreamError(
			{ type: "overloaded_error", message: "Overloaded" },
			"fallback",
			isAnthropicBalanceExhausted,
		);

		expect(error.errorType).toBe(AgentErrorType.ModelOverloaded);
		expect(error.message).toBe("Overloaded");
	});

	test("falls back to Unexpected for an unknown stream error", () => {
		const error = buildLlmStreamError(undefined, "fallback", isOpenAiLikeBalanceExhausted);

		expect(error.errorType).toBe(AgentErrorType.Unexpected);
		expect(error.message).toBe("fallback");
	});

	test("uses fallbackMessage when error.message is empty", () => {
		const error = buildLlmStreamError(
			{ code: "credit_balance_exhausted", message: "" },
			"fallback",
			isOpenAiLikeBalanceExhausted,
		);

		expect(error.errorType).toBe(AgentErrorType.BalanceExhausted);
		expect(error.message).toBe("fallback");
	});
});

describe("isRetryableLlmResponse", () => {
	test("retries a 5xx", () => {
		expect(isRetryableLlmResponse(502, new AgentError(AgentErrorType.ServiceUnavailable, "m"))).toBe(true);
	});

	test("does not retry an unconfigured GES", () => {
		expect(isRetryableLlmResponse(503, new AgentError(AgentErrorType.AiNotConfigured, "m"))).toBe(false);
	});
});

describe("buildLlmResponseError", () => {
	test("builds a BalanceExhausted error from an OpenAI 429 response", async () => {
		const response = new Response(JSON.stringify(OPENAI_INSUFFICIENT_QUOTA_BODY), { status: 429 });

		const error = await buildLlmResponseError(response, OPENAI_COMPLETIONS, "direct");

		expect(error.errorType).toBe(AgentErrorType.BalanceExhausted);
		expect(error.message).toBe(OPENAI_INSUFFICIENT_QUOTA_BODY.error.message);
	});

	test("builds a BalanceExhausted error from an Anthropic 400 response", async () => {
		const response = new Response(JSON.stringify(ANTHROPIC_LOW_BALANCE_BODY), { status: 400 });

		const error = await buildLlmResponseError(response, ANTHROPIC_MESSAGES, "direct");

		expect(error.errorType).toBe(AgentErrorType.BalanceExhausted);
		expect(error.message).toBe(ANTHROPIC_LOW_BALANCE_BODY.error.message);
	});

	test("falls back to the raw response text when the body isn't JSON", async () => {
		const response = new Response("upstream is down", { status: 500, statusText: "Internal Server Error" });

		const error = await buildLlmResponseError(response, OPENAI_COMPLETIONS, "direct");

		expect(error.errorType).toBe(AgentErrorType.ServiceUnavailable);
		expect(error.message).toBe("upstream is down");
	});

	test("keeps the HTTP status of the response", async () => {
		const response = new Response(JSON.stringify({ error: { message: "slow down" } }), { status: 429 });

		const error = await buildLlmResponseError(response, OPENAI_COMPLETIONS, "direct");

		expect(error.status).toBe(429);
	});

	test("falls back to statusText when the body is empty", async () => {
		const response = new Response(null, { status: 500, statusText: "Internal Server Error" });

		const error = await buildLlmResponseError(response, OPENAI_COMPLETIONS, "direct");

		expect(error.errorType).toBe(AgentErrorType.ServiceUnavailable);
		expect(error.message).toBe("Internal Server Error");
	});
});
