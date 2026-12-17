import { buildLlmStreamError, isAnthropicBalanceExhausted } from "../agentLlmChatError";
import type { ChatCompletionUsage, ChatIterationResult } from "../agentLlmContracts";
import type { AgentStreamHandler } from "../streamHandler/agentLlmStreamHandler";
import { type ToolCallAccumulator, toolCallAccsToCalls } from "../streamHandler/agentLlmToolCallAccumulator";
import { type AnthropicStreamEvent, parseAnthropicSseEvents } from "./agentLlmAnthropicFormat";

export class AnthropicAgentStreamHandler implements AgentStreamHandler {
	async collectStreamResult(
		body: ReadableStream<Uint8Array>,
		onContentDelta: (piece: string) => void,
		options?: { signal?: AbortSignal; onUsage?: (usage: ChatCompletionUsage) => void },
	): Promise<ChatIterationResult> {
		const signal = options?.signal;
		const onUsage = options?.onUsage;
		let fullContent = "";
		let fullReasoning = "";
		let finishReason: string | null = null;
		let cacheHitTokens = 0;
		let cacheMissTokens = 0;
		const toolAccs: ToolCallAccumulator = new Map();

		for await (const { data } of parseAnthropicSseEvents(body, { signal })) {
			const event = data as AnthropicStreamEvent;
			switch (event.type) {
				case "message_start": {
					const usage = event.message.usage;
					cacheHitTokens = usage?.cache_read_input_tokens ?? 0;
					cacheMissTokens = (usage?.input_tokens ?? 0) + (usage?.cache_creation_input_tokens ?? 0);
					break;
				}
				case "content_block_start":
					if (event.content_block.type === "tool_use")
						toolAccs.set(event.index, {
							id: event.content_block.id ?? "",
							name: event.content_block.name ?? "",
							arguments: "",
						});
					break;
				case "content_block_delta":
					if (event.delta.type === "text_delta") {
						fullContent += event.delta.text;
						onContentDelta(event.delta.text);
					} else if (event.delta.type === "thinking_delta") {
						fullReasoning += event.delta.thinking;
					} else if (event.delta.type === "input_json_delta") {
						const acc = toolAccs.get(event.index);
						if (acc) acc.arguments += event.delta.partial_json;
					}
					break;
				case "message_delta":
					if (event.delta.stop_reason) finishReason = event.delta.stop_reason;
					if (event.usage?.output_tokens != null) {
						const promptTokens = cacheHitTokens + cacheMissTokens;
						onUsage?.({
							prompt_tokens: promptTokens,
							completion_tokens: event.usage.output_tokens,
							total_tokens: promptTokens + event.usage.output_tokens,
							prompt_cache_hit_tokens: cacheHitTokens,
							prompt_cache_miss_tokens: cacheMissTokens,
						});
					}
					break;
				case "error":
					throw buildLlmStreamError(event.error, "Anthropic stream error", isAnthropicBalanceExhausted);
				default:
					break;
			}
		}

		const toolCalls = toolCallAccsToCalls(toolAccs);
		return {
			content: fullContent.length ? fullContent : null,
			reasoning_content: fullReasoning.length ? fullReasoning : null,
			...(toolCalls.length ? { tool_calls: toolCalls } : {}),
			finish_reason: finishReason,
		};
	}
}
