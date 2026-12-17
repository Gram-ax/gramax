/**
 * @jest-environment node
 */

import { AgentError, AgentErrorType } from "../../core/agentError";
import { AnthropicAgentStreamHandler } from "./agentLlmAnthropicStreamHandler";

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

describe("AnthropicAgentStreamHandler", () => {
	it("counts cached input tokens into the prompt and reports cache hits and misses", async () => {
		const usages: unknown[] = [];

		await new AnthropicAgentStreamHandler().collectStreamResult(
			createStream(
				{
					type: "message_start",
					message: {
						usage: { input_tokens: 50, cache_creation_input_tokens: 400, cache_read_input_tokens: 17000 },
					},
				},
				{ type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 120 } },
			),
			() => {},
			{ onUsage: (usage) => usages.push(usage) },
		);

		expect(usages).toEqual([
			{
				prompt_tokens: 17450,
				completion_tokens: 120,
				total_tokens: 17570,
				prompt_cache_hit_tokens: 17000,
				prompt_cache_miss_tokens: 450,
			},
		]);
	});

	it("classifies a mid-stream low credit balance error event as BalanceExhausted", async () => {
		const message = "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing.";
		const result = new AnthropicAgentStreamHandler().collectStreamResult(
			createStream({
				type: "error",
				error: { type: "invalid_request_error", message },
			}),
			() => {},
		);

		await expect(result).rejects.toBeInstanceOf(AgentError);
		await expect(result).rejects.toMatchObject({
			errorType: AgentErrorType.BalanceExhausted,
			message,
		});
	});

	it("classifies a mid-stream overloaded_error event as ModelOverloaded", async () => {
		const result = new AnthropicAgentStreamHandler().collectStreamResult(
			createStream({
				type: "error",
				error: { type: "overloaded_error", message: "Overloaded" },
			}),
			() => {},
		);

		await expect(result).rejects.toMatchObject({
			errorType: AgentErrorType.ModelOverloaded,
			message: "Overloaded",
		});
	});
});
