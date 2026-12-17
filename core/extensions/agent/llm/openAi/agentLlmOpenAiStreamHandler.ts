import { buildLlmStreamError, isOpenAiLikeBalanceExhausted } from "../agentLlmChatError";
import type { ChatCompletionUsage, ChatIterationResult } from "../agentLlmContracts";
import type { AgentStreamHandler } from "../streamHandler/agentLlmStreamHandler";
import { type ToolCallAccumulator, toolCallAccsToCalls } from "../streamHandler/agentLlmToolCallAccumulator";
import {
	type AgentLlmStreamChunk,
	mergeToolCallDeltas,
	parseChatCompletionSseJsonLines,
	pickReasoningPiece,
} from "./agentLlmOpenAiFormat";

export class OpenAiAgentStreamHandler implements AgentStreamHandler {
	async collectStreamResult(
		body: ReadableStream<Uint8Array>,
		onContentDelta: (piece: string) => void,
		options?: { signal?: AbortSignal; onUsage?: (usage: ChatCompletionUsage) => void },
	): Promise<ChatIterationResult> {
		const signal = options?.signal;
		const onUsage = options?.onUsage;
		let fullContent = "";
		let fullReasoning = "";
		const toolAccs: ToolCallAccumulator = new Map();
		let finishReason: string | null = null;

		for await (const raw of parseChatCompletionSseJsonLines(body, { signal })) {
			const json = raw as AgentLlmStreamChunk;
			if (json.error?.message || json.error?.code || json.error?.type) {
				throw buildLlmStreamError(json.error, "OpenAI stream error", isOpenAiLikeBalanceExhausted);
			}
			if (json.usage) {
				onUsage?.(json.usage);
			}
			const choice = json.choices?.[0];
			if (!choice) continue;
			const delta = choice.delta;
			if (delta?.content) {
				fullContent += delta.content;
				onContentDelta(delta.content);
			}
			const reasoningPiece = pickReasoningPiece(json, choice);
			if (reasoningPiece) {
				fullReasoning += reasoningPiece;
			}
			mergeToolCallDeltas(toolAccs, delta?.tool_calls);
			if (choice.finish_reason != null && choice.finish_reason !== "") {
				finishReason = choice.finish_reason;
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
