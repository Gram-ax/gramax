import type { LlmProviderError } from "../agentLlmChatError";
import { readSseEventBlocks } from "../streamHandler/agentLlmSseReader";

export type AnthropicStreamEvent =
	| {
			type: "message_start";
			message: {
				usage?: {
					input_tokens?: number;
					cache_creation_input_tokens?: number;
					cache_read_input_tokens?: number;
				};
			};
	  }
	| { type: "content_block_start"; index: number; content_block: { type: string; id?: string; name?: string } }
	| {
			type: "content_block_delta";
			index: number;
			delta:
				| { type: "text_delta"; text: string }
				| { type: "thinking_delta"; thinking: string }
				| { type: "input_json_delta"; partial_json: string }
				| { type: "signature_delta"; signature: string };
	  }
	| { type: "content_block_stop"; index: number }
	| { type: "message_delta"; delta: { stop_reason?: string | null }; usage?: { output_tokens?: number } }
	| { type: "message_stop" }
	| { type: "ping" }
	| { type: "error"; error?: LlmProviderError };

export async function* parseAnthropicSseEvents(
	body: ReadableStream<Uint8Array>,
	options?: { signal?: AbortSignal },
): AsyncGenerator<{ event: string; data: unknown }, void, undefined> {
	for await (const lines of readSseEventBlocks(body, options)) {
		const eventLine = lines.find((line) => line.startsWith("event:"));
		const dataLines = lines.filter((line) => line.startsWith("data:"));
		if (!eventLine || !dataLines.length) continue;
		const event = eventLine.slice(6).trim();
		const payload = dataLines.map((line) => line.slice(5).trim()).join("\n");
		try {
			yield { event, data: JSON.parse(payload) };
		} catch {
			/* skip invalid JSON */
		}
	}
}
