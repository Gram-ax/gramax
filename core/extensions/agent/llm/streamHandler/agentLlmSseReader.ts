import { AgentError, AgentErrorType } from "../../core/agentError";

// Reads an SSE stream and yields each event block as its raw lines, split on the blank-line
// separator. Both OpenAI's `data:`-only events and Anthropic's `event:`/`data:` pairs are built
// on this same framing — only the interpretation of the lines differs per format.
export async function* readSseEventBlocks(
	body: ReadableStream<Uint8Array>,
	options?: { signal?: AbortSignal },
): AsyncGenerator<string[], void, undefined> {
	const signal = options?.signal;
	const reader = body.getReader();
	const decoder = new TextDecoder();
	let buffer = "";
	for (;;) {
		if (signal?.aborted) return;
		const { done, value } = await readChunk(reader, signal);
		if (done) break;
		buffer += decoder.decode(value, { stream: true });
		for (;;) {
			const separator = buffer.match(/\r?\n\r?\n/);
			if (!separator || separator.index === undefined) break;
			const rawBlock = buffer.slice(0, separator.index);
			buffer = buffer.slice(separator.index + separator[0].length);
			yield rawBlock.split(/\r?\n/);
		}
	}
}

async function readChunk(
	reader: ReadableStreamDefaultReader<Uint8Array>,
	signal?: AbortSignal,
): Promise<ReadableStreamReadResult<Uint8Array>> {
	try {
		return await reader.read();
	} catch (error) {
		if (signal?.aborted) throw error;
		throw new AgentError(AgentErrorType.NetworkError, error instanceof Error ? error.message : String(error));
	}
}
