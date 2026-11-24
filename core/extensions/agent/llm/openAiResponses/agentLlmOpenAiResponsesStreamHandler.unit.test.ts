/**
 * @jest-environment node
 */

import { AgentError } from "../../core/agentError";
import { OpenAiResponsesStreamHandler } from "./agentLlmOpenAiResponsesStreamHandler";

const createStream = (...events: unknown[]) =>
	new ReadableStream<Uint8Array>({
		start(controller) {
			for (const event of events) {
				const { type } = event as { type: string };
				controller.enqueue(new TextEncoder().encode(`event: ${type}\ndata: ${JSON.stringify(event)}\n\n`));
			}
			controller.close();
		},
	});

const collect = (stream: ReadableStream<Uint8Array>) => {
	const deltas: string[] = [];
	const usages: unknown[] = [];
	const result = new OpenAiResponsesStreamHandler().collectStreamResult(stream, (piece) => deltas.push(piece), {
		onUsage: (usage) => usages.push(usage),
	});
	return { result, deltas, usages };
};

const USAGE = {
	input_tokens: 36,
	input_tokens_details: { cached_tokens: 0 },
	output_tokens: 87,
	output_tokens_details: { reasoning_tokens: 64 },
	total_tokens: 123,
};

describe("OpenAiResponsesStreamHandler", () => {
	it("collects streamed text and usage", async () => {
		const { result, deltas, usages } = collect(
			createStream(
				{ type: "response.created", response: { id: "resp_1", status: "in_progress", usage: null } },
				{ type: "response.output_item.added", output_index: 0, item: { type: "reasoning" } },
				{ type: "response.output_item.added", output_index: 1, item: { type: "message" } },
				{ type: "response.output_text.delta", output_index: 1, delta: "Hel" },
				{ type: "response.output_text.delta", output_index: 1, delta: "lo" },
				{ type: "response.completed", response: { id: "resp_1", status: "completed", usage: USAGE } },
			),
		);

		expect(await result).toEqual({ content: "Hello", reasoning_content: null, finish_reason: "completed" });
		expect(deltas).toEqual(["Hel", "lo"]);
		expect(usages).toEqual([{ prompt_tokens: 36, completion_tokens: 87, total_tokens: 123 }]);
	});

	it("collects parallel function calls in output order", async () => {
		const { result } = collect(
			createStream(
				{
					type: "response.output_item.added",
					output_index: 1,
					item: { type: "function_call", call_id: "call_b", name: "read_article", arguments: "" },
				},
				{
					type: "response.output_item.added",
					output_index: 0,
					item: { type: "function_call", call_id: "call_a", name: "search_catalogs", arguments: "" },
				},
				{ type: "response.function_call_arguments.delta", output_index: 0, delta: '{"query":' },
				{ type: "response.function_call_arguments.delta", output_index: 1, delta: '{"path":"a.md"}' },
				{ type: "response.function_call_arguments.delta", output_index: 0, delta: '"docs"}' },
				{
					type: "response.output_item.done",
					output_index: 0,
					item: {
						type: "function_call",
						call_id: "call_a",
						name: "search_catalogs",
						arguments: '{"query":"docs"}',
					},
				},
				{ type: "response.completed", response: { status: "completed", usage: USAGE } },
			),
		);

		expect(await result).toEqual({
			content: null,
			reasoning_content: null,
			tool_calls: [
				{
					id: "call_a",
					type: "function",
					function: { name: "search_catalogs", arguments: '{"query":"docs"}' },
				},
				{ id: "call_b", type: "function", function: { name: "read_article", arguments: '{"path":"a.md"}' } },
			],
			finish_reason: "completed",
		});
	});

	it("reports the incomplete reason and usage of an incomplete response", async () => {
		const { result, usages } = collect(
			createStream(
				{ type: "response.output_text.delta", output_index: 0, delta: "Partial" },
				{
					type: "response.incomplete",
					response: {
						status: "incomplete",
						incomplete_details: { reason: "max_output_tokens" },
						usage: USAGE,
					},
				},
			),
		);

		expect(await result).toEqual({
			content: "Partial",
			reasoning_content: null,
			finish_reason: "max_output_tokens",
		});
		expect(usages).toHaveLength(1);
	});

	it("throws the error of a failed response", async () => {
		const { result } = collect(
			createStream({
				type: "response.failed",
				response: { status: "failed", error: { code: "server_error", message: "Upstream failed" } },
			}),
		);

		await expect(result).rejects.toEqual(expect.objectContaining({ message: "Upstream failed" }));
		await expect(result).rejects.toBeInstanceOf(AgentError);
	});

	it("throws a stream error event", async () => {
		const { result } = collect(createStream({ type: "error", code: "rate_limit_exceeded", message: "Slow down" }));

		await expect(result).rejects.toEqual(expect.objectContaining({ message: "Slow down" }));
	});
});
