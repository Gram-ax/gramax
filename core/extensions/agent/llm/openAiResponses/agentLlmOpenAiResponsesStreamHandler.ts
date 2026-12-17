import { buildLlmStreamError, isOpenAiLikeBalanceExhausted } from "../agentLlmChatError";
import type { ChatCompletionUsage, ChatIterationResult } from "../agentLlmContracts";
import type { AgentStreamHandler } from "../streamHandler/agentLlmStreamHandler";
import { type ToolCallAccumulator, toolCallAccsToCalls } from "../streamHandler/agentLlmToolCallAccumulator";
import { parseResponsesSseEvents, type ResponsesUsage } from "./agentLlmOpenAiResponsesFormat";

const toChatCompletionUsage = (usage: ResponsesUsage): ChatCompletionUsage => ({
	prompt_tokens: usage.input_tokens,
	completion_tokens: usage.output_tokens,
	total_tokens: usage.total_tokens,
});

export class OpenAiResponsesStreamHandler implements AgentStreamHandler {
	async collectStreamResult(
		body: ReadableStream<Uint8Array>,
		onContentDelta: (piece: string) => void,
		options?: { signal?: AbortSignal; onUsage?: (usage: ChatCompletionUsage) => void },
	): Promise<ChatIterationResult> {
		let fullContent = "";
		let finishReason: string | null = null;
		const toolAccs: ToolCallAccumulator = new Map();

		for await (const event of parseResponsesSseEvents(body, { signal: options?.signal })) {
			switch (event.type) {
				case "response.output_text.delta":
					fullContent += event.delta;
					onContentDelta(event.delta);
					break;
				case "response.output_item.added":
					if (event.item.type === "function_call")
						toolAccs.set(event.output_index, {
							id: event.item.call_id,
							name: event.item.name,
							arguments: "",
						});
					break;
				case "response.function_call_arguments.delta": {
					const acc = toolAccs.get(event.output_index);
					if (acc) acc.arguments += event.delta;
					break;
				}
				case "response.output_item.done":
					if (event.item.type === "function_call")
						toolAccs.set(event.output_index, {
							id: event.item.call_id,
							name: event.item.name,
							arguments: event.item.arguments,
						});
					break;
				case "response.completed":
				case "response.incomplete":
					if (event.response.usage) options?.onUsage?.(toChatCompletionUsage(event.response.usage));
					finishReason = event.response.incomplete_details?.reason ?? event.response.status ?? null;
					break;
				case "response.failed":
					throw buildLlmStreamError(
						event.response.error ?? undefined,
						"OpenAI response failed",
						isOpenAiLikeBalanceExhausted,
					);
				case "error":
					throw buildLlmStreamError(
						event.error ?? event,
						"OpenAI stream error",
						isOpenAiLikeBalanceExhausted,
					);
				default:
					break;
			}
		}

		const toolCalls = toolCallAccsToCalls(toolAccs);
		return {
			content: fullContent.length ? fullContent : null,
			reasoning_content: null,
			...(toolCalls.length ? { tool_calls: toolCalls } : {}),
			finish_reason: finishReason,
		};
	}
}
