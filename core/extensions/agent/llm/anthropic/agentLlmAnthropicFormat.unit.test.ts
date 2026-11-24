/**
 * @jest-environment node
 */

import { parseAnthropicSseEvents } from "./agentLlmAnthropicFormat";

const createStream = (...chunks: string[]) =>
	new ReadableStream<Uint8Array>({
		start(controller) {
			for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
			controller.close();
		},
	});

describe("parseAnthropicSseEvents", () => {
	it("parses named events split across multiple chunks", async () => {
		const stream = createStream(
			'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":10}}}\n\n',
			'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hi"}}\n\n',
		);

		const events = [];
		for await (const event of parseAnthropicSseEvents(stream)) events.push(event);

		expect(events).toEqual([
			{ event: "message_start", data: { type: "message_start", message: { usage: { input_tokens: 10 } } } },
			{
				event: "content_block_delta",
				data: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Hi" } },
			},
		]);
	});

	it("skips events with invalid JSON payloads", async () => {
		const stream = createStream(
			"event: ping\ndata: not json\n\n",
			'event: message_stop\ndata: {"type":"message_stop"}\n\n',
		);

		const events = [];
		for await (const event of parseAnthropicSseEvents(stream)) events.push(event);

		expect(events).toEqual([{ event: "message_stop", data: { type: "message_stop" } }]);
	});

	it("ignores blocks without an event line", async () => {
		const stream = createStream(": keep-alive\n\n", 'event: message_stop\ndata: {"type":"message_stop"}\n\n');

		const events = [];
		for await (const event of parseAnthropicSseEvents(stream)) events.push(event);

		expect(events).toEqual([{ event: "message_stop", data: { type: "message_stop" } }]);
	});
});
