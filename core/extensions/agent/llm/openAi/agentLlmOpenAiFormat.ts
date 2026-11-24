import type { LlmProviderError } from "../agentLlmChatError";
import type { ChatCompletionUsage } from "../agentLlmContracts";
import { readSseEventBlocks } from "../streamHandler/agentLlmSseReader";
import type { ToolCallAccumulator } from "../streamHandler/agentLlmToolCallAccumulator";

export type ChatCompletionToolCallDelta = {
	index?: number;
	id?: string;
	type?: string;
	function?: { name?: string; arguments?: string };
};

export type AgentLlmStreamChunk = {
	choices?: Array<{
		delta?: {
			role?: string;
			content?: string | null;
			reasoning_content?: string | null;
			reasoning?: string | null;
			tool_calls?: ChatCompletionToolCallDelta[];
		};
		message?: {
			content?: string | null;
			reasoning_content?: string | null;
			reasoning?: string | null;
		};
		finish_reason?: string | null;
	}>;
	error?: LlmProviderError;
	reasoning_content?: string | null;
	reasoning?: string | null;
	usage?: ChatCompletionUsage;
};

export async function* parseChatCompletionSseJsonLines(
	body: ReadableStream<Uint8Array>,
	options?: { signal?: AbortSignal },
): AsyncGenerator<unknown, void, undefined> {
	for await (const lines of readSseEventBlocks(body, options)) {
		const dataLine = lines.find((line) => line.startsWith("data:"));
		if (!dataLine) continue;
		const payload = dataLine.slice(5).trim();
		if (payload === "[DONE]") return;
		try {
			yield JSON.parse(payload) as unknown;
		} catch {
			/* skip invalid JSON */
		}
	}
}

export const pickReasoningPiece = (
	json: AgentLlmStreamChunk,
	choice: NonNullable<AgentLlmStreamChunk["choices"]>[number],
): string => {
	const candidates = [
		choice.delta?.reasoning_content,
		choice.delta?.reasoning,
		choice.message?.reasoning_content,
		choice.message?.reasoning,
		json.reasoning_content,
		json.reasoning,
	];
	for (const candidate of candidates) {
		if (typeof candidate === "string" && candidate.length > 0) return candidate;
	}
	return "";
};

export const mergeToolCallDeltas = (
	accs: ToolCallAccumulator,
	deltas: ChatCompletionToolCallDelta[] | undefined,
): void => {
	if (!deltas?.length) return;
	for (const part of deltas) {
		const idx = typeof part.index === "number" ? part.index : 0;
		let call = accs.get(idx);
		if (!call) {
			call = { id: "", name: "", arguments: "" };
			accs.set(idx, call);
		}
		if (part.id) call.id = part.id;
		if (part.function?.name) call.name += part.function.name;
		if (part.function?.arguments) call.arguments += part.function.arguments;
	}
};
