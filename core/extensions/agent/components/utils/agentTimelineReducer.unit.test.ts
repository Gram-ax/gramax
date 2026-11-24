import { mapAgentTimelineToViewModel } from "@ext/agent/components/utils/agentTimeline";
import { AgentErrorType } from "@ext/agent/core/agentError";
import type { AgentEvent } from "@ext/agent/core/events";
import { reduceTimeline } from "./agentTimelineReducer";

const failedTurn: AgentEvent[] = [
	{ type: "user_message", turnId: "turn-1", ts: 1, content: "hi" },
	{ type: "error", turnId: "turn-1", ts: 2, message: "down", errorType: AgentErrorType.ServiceUnavailable },
	{ type: "turn_finished", turnId: "turn-1", ts: 3, status: "failed" },
];

const retriedTurn: AgentEvent[] = [
	{ type: "turn_retried", turnId: "turn-2", ts: 4 },
	{ type: "assistant_message", turnId: "turn-2", ts: 5, content: "hello", contentPreview: "hello" },
	{ type: "turn_finished", turnId: "turn-2", ts: 6, status: "completed" },
];

const kinds = (events: AgentEvent[]) =>
	mapAgentTimelineToViewModel(reduceTimeline([], events)).messages.map((message) => message.kind);

describe("reduceTimeline error dismissal", () => {
	test("hides errors once the user sends the next message", () => {
		const nextTurn: AgentEvent[] = [
			{ type: "user_message", turnId: "turn-2", ts: 4, content: "again" },
			{ type: "assistant_message", turnId: "turn-2", ts: 5, content: "hello", contentPreview: "hello" },
			{ type: "turn_finished", turnId: "turn-2", ts: 6, status: "completed" },
		];
		expect(kinds([...failedTurn, ...nextTurn])).not.toContain("error");
	});

	test("keeps the error of the latest turn visible", () => {
		expect(kinds(failedTurn)).toContain("error");
	});

	test("dismisses client-side errors on the next message", () => {
		const prev = reduceTimeline([], failedTurn.slice(0, 1));
		const withLocalError = [
			...prev,
			{
				kind: "error" as const,
				ts: 2,
				errorType: AgentErrorType.SendFailed,
				retryWith: "send" as const,
			},
		];
		const next = reduceTimeline(withLocalError, [{ type: "user_message", turnId: "turn-2", ts: 3, content: "hi" }]);
		expect(mapAgentTimelineToViewModel(next).messages.map((message) => message.kind)).toEqual(["user", "user"]);
	});

	test("hides the error of the retried turn", () => {
		expect(kinds([...failedTurn, ...retriedTurn])).toEqual(["user", "turn_duration", "assistant", "turn_duration"]);
	});

	test("keeps only the new error when the retry fails again", () => {
		const failedAgain: AgentEvent[] = [
			{ type: "turn_retried", turnId: "turn-2", ts: 4 },
			{ type: "error", turnId: "turn-2", ts: 5, message: "down", errorType: AgentErrorType.ServiceUnavailable },
			{ type: "turn_finished", turnId: "turn-2", ts: 6, status: "failed" },
		];
		const messages = mapAgentTimelineToViewModel(reduceTimeline([], [...failedTurn, ...failedAgain])).messages;
		expect(messages.filter((message) => message.kind === "error")).toHaveLength(1);
		expect(new Set(messages.map((message) => message.id)).size).toBe(messages.length);
	});

	test("hides the error when the retry arrives in a later poll", () => {
		const prev = reduceTimeline([], failedTurn);
		mapAgentTimelineToViewModel(prev);
		const { messages } = mapAgentTimelineToViewModel(reduceTimeline(prev, retriedTurn));
		expect(messages.map((message) => message.kind)).not.toContain("error");
		expect(new Set(messages.map((message) => message.id)).size).toBe(messages.length);
	});
});
