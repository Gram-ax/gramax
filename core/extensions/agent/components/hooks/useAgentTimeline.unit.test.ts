import { mapAgentTimelineToViewModel } from "@ext/agent/components/utils/agentTimeline";
import { AgentErrorType } from "@ext/agent/core/agentError";
import { act, renderHook } from "@testing-library/react";
import { useAgentTimeline } from "./useAgentTimeline";

const errorRetryWith = (result: { current: ReturnType<typeof useAgentTimeline> }) =>
	mapAgentTimelineToViewModel(result.current.timeline).messages.flatMap((message) =>
		message.kind === "error" ? [message.retryWith] : [],
	);

describe("useAgentTimeline error retry path", () => {
	test("a failed retry request is retried as a turn, not by resending the empty draft", () => {
		const { result } = renderHook(() => useAgentTimeline());

		act(() =>
			result.current.applyEvents([
				{ type: "user_message", turnId: "turn-1", ts: 1, content: "hi" },
				{ type: "error", turnId: "turn-1", ts: 2, message: "slow down", errorType: AgentErrorType.RateLimited },
			]),
		);
		act(() => result.current.appendError(AgentErrorType.SendFailed, "retry"));

		expect(errorRetryWith(result)).toEqual(["retry", "retry"]);
	});

	test("a failed send is retried by resending the restored draft", () => {
		const { result } = renderHook(() => useAgentTimeline());

		act(() => result.current.appendError(AgentErrorType.SendFailed, "send"));

		expect(errorRetryWith(result)).toEqual(["send"]);
	});

	test("a client-side error carries no technical details", () => {
		const { result } = renderHook(() => useAgentTimeline());

		act(() => result.current.appendError(AgentErrorType.SendFailed, "send"));

		const [error] = mapAgentTimelineToViewModel(result.current.timeline).messages;
		expect(error).toMatchObject({ kind: "error" });
		expect(error.kind === "error" && error.statusText).toBeUndefined();
	});
});
