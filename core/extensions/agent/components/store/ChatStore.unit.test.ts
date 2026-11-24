import {
	type AgentChatHealthcheckStatus,
	setAgentChatHealthcheck,
} from "@ext/agent/components/store/AgentChatHealthcheckStore";
import { AgentErrorType } from "@ext/agent/core/agentError";
import { renderHook } from "@testing-library/react";
import { setChatState, useChatErrorRetry } from "./ChatStore";

const onRetry = () => {};

const renderErrorRetry = (status: AgentChatHealthcheckStatus) => {
	setAgentChatHealthcheck({ status });
	setChatState({
		isSending: false,
		onRetry,
		messages: [
			{
				id: "e1",
				kind: "error",
				ts: 1,
				errorType: AgentErrorType.ServiceUnavailable,
				retryWith: "retry",
			},
		],
	});
	return renderHook(() => useChatErrorRetry("e1", false)).result.current;
};

describe("useChatErrorRetry", () => {
	test("offers retry while the agent is available", () => {
		expect(renderErrorRetry("available")).toBe(onRetry);
	});

	test("offers retry when no healthcheck target exists", () => {
		expect(renderErrorRetry("idle")).toBe(onRetry);
	});

	test("hides retry while the agent is being checked", () => {
		expect(renderErrorRetry("checking")).toBeUndefined();
	});

	test("hides retry while the agent is unavailable", () => {
		expect(renderErrorRetry("unavailable")).toBeUndefined();
	});
});
