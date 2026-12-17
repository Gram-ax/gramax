import type { LlmProviderError } from "../agentLlmChatError";
import { readSseEventBlocks } from "../streamHandler/agentLlmSseReader";

export type ResponsesInputItem =
	| { role: "user" | "assistant"; content: string }
	| { type: "function_call"; call_id: string; name: string; arguments: string }
	| { type: "function_call_output"; call_id: string; output: string };

export type ResponsesTool = {
	type: "function";
	name: string;
	description: string;
	parameters: Record<string, unknown>;
	strict: false;
};

export type ResponsesUsage = { input_tokens?: number; output_tokens?: number; total_tokens?: number };

type ResponsesFunctionCallItem = { type: "function_call"; call_id: string; name: string; arguments: string };

// With only function tools enabled the model emits messages, reasoning and function calls.
type ResponsesOutputItem = ResponsesFunctionCallItem | { type: "message" | "reasoning" };

type ResponsesSnapshot = {
	status?: string;
	usage?: ResponsesUsage | null;
	incomplete_details?: { reason?: string } | null;
	error?: LlmProviderError | null;
};

export type ResponsesStreamEvent =
	| { type: "response.output_text.delta"; delta: string }
	| { type: "response.output_item.added"; output_index: number; item: ResponsesOutputItem }
	| { type: "response.function_call_arguments.delta"; output_index: number; delta: string }
	| { type: "response.output_item.done"; output_index: number; item: ResponsesOutputItem }
	| { type: "response.completed" | "response.incomplete" | "response.failed"; response: ResponsesSnapshot }
	| { type: "error"; message?: string; code?: string; error?: LlmProviderError | null };

export async function* parseResponsesSseEvents(
	body: ReadableStream<Uint8Array>,
	options?: { signal?: AbortSignal },
): AsyncGenerator<ResponsesStreamEvent, void, undefined> {
	for await (const lines of readSseEventBlocks(body, options)) {
		const dataLines = lines.filter((line) => line.startsWith("data:"));
		if (!dataLines.length) continue;
		try {
			yield JSON.parse(dataLines.map((line) => line.slice(5).trim()).join("\n")) as ResponsesStreamEvent;
		} catch {
			/* skip invalid JSON */
		}
	}
}
