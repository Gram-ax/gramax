/**
 * @jest-environment node
 */

import { AgentError, AgentErrorType } from "../../core/agentError";
import { OpenAiAgentStreamHandler } from "./agentLlmOpenAiStreamHandler";

const createStream = (...chunks: unknown[]) =>
	new ReadableStream<Uint8Array>({
		start(controller) {
			for (const chunk of chunks) {
				controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(chunk)}\n\n`));
			}
			controller.enqueue(new TextEncoder().encode("data: [DONE]\n\n"));
			controller.close();
		},
	});

describe("OpenAiAgentStreamHandler", () => {
	it("classifies an OpenAI balance-exhausted stream error as BalanceExhausted", async () => {
		const message = "You have no credits remaining.";
		const result = new OpenAiAgentStreamHandler().collectStreamResult(
			createStream({
				error: { type: "insufficient_quota", code: "credit_balance_exhausted", message },
			}),
			() => {},
		);

		await expect(result).rejects.toBeInstanceOf(AgentError);
		await expect(result).rejects.toMatchObject({
			errorType: AgentErrorType.BalanceExhausted,
			message,
		});
	});

	it("classifies a DeepSeek Insufficient Balance stream error as BalanceExhausted", async () => {
		const result = new OpenAiAgentStreamHandler().collectStreamResult(
			createStream({
				error: {
					message: "Insufficient Balance",
					type: "unknown_error",
					param: null,
					code: "invalid_request_error",
				},
			}),
			() => {},
		);

		await expect(result).rejects.toMatchObject({
			errorType: AgentErrorType.BalanceExhausted,
			message: "Insufficient Balance",
		});
	});

	it("classifies a balance-exhausted stream error without a message using the fallback text", async () => {
		const result = new OpenAiAgentStreamHandler().collectStreamResult(
			createStream({
				error: { code: "credit_balance_exhausted", type: "insufficient_quota" },
			}),
			() => {},
		);

		await expect(result).rejects.toMatchObject({
			errorType: AgentErrorType.BalanceExhausted,
			message: "OpenAI stream error",
		});
	});

	it("ignores chunks with an empty error object and collects content", async () => {
		const deltas: string[] = [];
		const result = await new OpenAiAgentStreamHandler().collectStreamResult(
			createStream({ error: {} }, { choices: [{ delta: { content: "Hi" }, finish_reason: "stop" }] }),
			(piece) => deltas.push(piece),
		);

		expect(result).toEqual({ content: "Hi", reasoning_content: null, finish_reason: "stop" });
		expect(deltas).toEqual(["Hi"]);
	});
});
