/**
 * @jest-environment node
 */

import type { ToolCallAccumulator } from "../streamHandler/agentLlmToolCallAccumulator";
import {
	type AgentLlmStreamChunk,
	mergeToolCallDeltas,
	parseChatCompletionSseJsonLines,
	pickReasoningPiece,
} from "./agentLlmOpenAiFormat";

const createStream = (...chunks: string[]) =>
	new ReadableStream<Uint8Array>({
		start(controller) {
			for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
			controller.close();
		},
	});

describe("parseChatCompletionSseJsonLines", () => {
	it("parses data lines split across multiple chunks", async () => {
		const stream = createStream(
			'data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n',
			'data: {"choices":[{"delta":{"content":"!"}}]}\n\n',
		);

		const chunks = [];
		for await (const chunk of parseChatCompletionSseJsonLines(stream)) chunks.push(chunk);

		expect(chunks).toEqual([
			{ choices: [{ delta: { content: "Hi" } }] },
			{ choices: [{ delta: { content: "!" } }] },
		]);
	});

	it("stops at the [DONE] sentinel", async () => {
		const stream = createStream(
			'data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n',
			"data: [DONE]\n\n",
			'data: {"choices":[{"delta":{"content":"unreachable"}}]}\n\n',
		);

		const chunks = [];
		for await (const chunk of parseChatCompletionSseJsonLines(stream)) chunks.push(chunk);

		expect(chunks).toEqual([{ choices: [{ delta: { content: "Hi" } }] }]);
	});

	it("skips blocks with invalid JSON payloads", async () => {
		const stream = createStream("data: not json\n\n", 'data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n');

		const chunks = [];
		for await (const chunk of parseChatCompletionSseJsonLines(stream)) chunks.push(chunk);

		expect(chunks).toEqual([{ choices: [{ delta: { content: "Hi" } }] }]);
	});

	it("ignores blocks without a data line", async () => {
		const stream = createStream(": keep-alive\n\n", 'data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n');

		const chunks = [];
		for await (const chunk of parseChatCompletionSseJsonLines(stream)) chunks.push(chunk);

		expect(chunks).toEqual([{ choices: [{ delta: { content: "Hi" } }] }]);
	});
});

describe("pickReasoningPiece", () => {
	it("prefers delta.reasoning_content over other candidates", () => {
		const json: AgentLlmStreamChunk = { reasoning_content: "fallback" };
		const choice = { delta: { reasoning_content: "primary", reasoning: "secondary" } };

		expect(pickReasoningPiece(json, choice)).toBe("primary");
	});

	it("falls back through message and top-level fields when the delta has none", () => {
		const json: AgentLlmStreamChunk = { reasoning: "top-level" };
		const choice = { message: {} };

		expect(pickReasoningPiece(json, choice)).toBe("top-level");
	});

	it("returns an empty string when no candidate is present", () => {
		expect(pickReasoningPiece({}, {})).toBe("");
	});
});

describe("mergeToolCallDeltas", () => {
	it("accumulates fragmented arguments per index", () => {
		const accs: ToolCallAccumulator = new Map();

		mergeToolCallDeltas(accs, [{ index: 0, id: "call-1", function: { name: "search", arguments: '{"q":' } }]);
		mergeToolCallDeltas(accs, [{ index: 0, function: { arguments: '"gramax"}' } }]);

		expect(accs.get(0)).toEqual({ id: "call-1", name: "search", arguments: '{"q":"gramax"}' });
	});

	it("does nothing when there are no deltas", () => {
		const accs: ToolCallAccumulator = new Map();

		mergeToolCallDeltas(accs, undefined);

		expect(accs.size).toBe(0);
	});

	it("defaults to index 0 when the delta omits it", () => {
		const accs: ToolCallAccumulator = new Map();

		mergeToolCallDeltas(accs, [{ id: "call-1", function: { name: "search", arguments: "{}" } }]);

		expect(accs.get(0)).toEqual({ id: "call-1", name: "search", arguments: "{}" });
	});
});
