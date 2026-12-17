import { logWarn } from "@ext/loggers/opentelemetry";
export type NDJsonReadStream = ReadableStreamDefaultReader<Uint8Array<ArrayBufferLike>>;

export async function* readNDJson<T>(
	reader: NDJsonReadStream,
	signal?: AbortSignal,
	strict = false,
): AsyncGenerator<T, void, void> {
	const decoder = new TextDecoder("utf-8");
	let buffer = "";

	for (;;) {
		if (signal?.aborted) {
			void reader.cancel(signal.reason).catch(() => {});
			signal.throwIfAborted();
		}

		const { value, done } = await reader.read();
		if (signal?.aborted) {
			if (!done) void reader.cancel(signal.reason).catch(() => {});
			signal.throwIfAborted();
		}
		if (done) {
			break;
		}

		buffer += decoder.decode(value, { stream: true });

		const lines = buffer.split("\n");

		buffer = lines.pop() ?? "";

		for (const line of lines) {
			if (!line.trim()) continue;
			const item = strict ? (JSON.parse(line) as T) : parseItem<T>(line);
			if (item !== undefined) yield item;
		}
	}

	buffer += decoder.decode();
	for (const line of buffer.split("\n")) {
		if (!line.trim()) continue;
		const item = strict ? (JSON.parse(line) as T) : parseItem<T>(line);
		if (item !== undefined) yield item;
	}
}

function parseItem<T>(line: string): T | undefined {
	try {
		return JSON.parse(line);
	} catch {
		logWarn("ndjson-line-invalid");
	}
	return undefined;
}
