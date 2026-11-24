import type { ChatMessage } from "@ext/agent/components/types/chat";
import { AgentErrorType } from "@ext/agent/core/agentError";
import { getRetryableErrorId } from "./agentErrorRetry";

const error = (id: string, errorType?: AgentErrorType): ChatMessage => ({
	id,
	kind: "error",
	ts: 1,
	statusText: "",
	errorType,
	retryWith: "retry",
});

const user: ChatMessage = { id: "user", kind: "user", ts: 0, userText: "hi" };

describe("getRetryableErrorId", () => {
	test("returns the latest retryable error", () => {
		expect(getRetryableErrorId([user, error("e1", AgentErrorType.ServiceUnavailable)], false)).toBe("e1");
	});

	test("treats an error without type as unexpected and retryable", () => {
		expect(getRetryableErrorId([user, error("e1")], false)).toBe("e1");
	});

	test("ignores passive messages after the error", () => {
		const messages: ChatMessage[] = [
			user,
			error("e1", AgentErrorType.NetworkError),
			{ id: "d", kind: "turn_duration", ts: 2 },
			{ id: "c", kind: "context_compacted", ts: 3 },
			{ id: "w", kind: "warning", ts: 4, statusText: "" },
		];
		expect(getRetryableErrorId(messages, false)).toBe("e1");
	});

	test("hides retry once the conversation moved on", () => {
		expect(getRetryableErrorId([error("e1", AgentErrorType.NetworkError), user], false)).toBeNull();
		expect(
			getRetryableErrorId(
				[error("e1", AgentErrorType.NetworkError), { id: "x", kind: "cancelled", ts: 2 }],
				false,
			),
		).toBeNull();
	});

	test.each([
		AgentErrorType.Forbidden,
		AgentErrorType.AiNotConfigured,
		AgentErrorType.UpstreamRejected,
		AgentErrorType.BalanceExhausted,
		AgentErrorType.Unauthorized,
		AgentErrorType.SessionExpired,
	])("does not offer retry for %s", (errorType) => {
		expect(getRetryableErrorId([user, error("e1", errorType)], false)).toBeNull();
	});

	test.each([AgentErrorType.Unauthorized, AgentErrorType.AiNotConfigured, AgentErrorType.UpstreamRejected])(
		"offers retry for %s in GES Cloud, where it reads as the AI agent not answering",
		(errorType) => {
			expect(getRetryableErrorId([user, error("e1", errorType)], true)).toBe("e1");
		},
	);

	test("returns null for an empty feed", () => {
		expect(getRetryableErrorId([], false)).toBeNull();
	});
});
