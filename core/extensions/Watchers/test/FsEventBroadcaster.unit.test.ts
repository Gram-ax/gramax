/**
 * @jest-environment jsdom
 */
import { BroadcastChannel as NodeBroadcastChannel } from "worker_threads";

// jsdom doesn't expose BroadcastChannel; polyfill from worker_threads
if (typeof globalThis.BroadcastChannel === "undefined") {
	(globalThis as unknown as { BroadcastChannel: typeof BroadcastChannel }).BroadcastChannel =
		NodeBroadcastChannel as unknown as typeof BroadcastChannel;
}

import { BROADCAST_CHANNEL_NAME, type FsEventBroadcast } from "@ext/Watchers/FsEvent";
import { broadcastFsEvent } from "@ext/Watchers/FsEventBroadcaster";

describe("FsEventBroadcaster", () => {
	let received: FsEventBroadcast[];
	let listener: BroadcastChannel;

	beforeEach(() => {
		received = [];
		listener = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
		listener.onmessage = (ev) => received.push(ev.data);
	});

	afterEach(() => listener.close());

	const flushed = async () => {
		await new Promise<void>((r) => queueMicrotask(() => r()));
		await new Promise<void>((r) => setTimeout(r, 20));
	};

	test("batches multiple events in single microtask flush", async () => {
		broadcastFsEvent("/ws", { relPath: "a.md", kind: { type: "modified" } });
		broadcastFsEvent("/ws", { relPath: "b.md", kind: { type: "created" } });
		broadcastFsEvent("/ws", { relPath: "c.md", kind: { type: "removed" } });
		await flushed();

		expect(received.length).toBe(1);
		expect(received[0].root).toBe("/ws");
		expect(received[0].events.map((e) => e.relPath)).toEqual(["a.md", "b.md", "c.md"]);
	});

	test("keeps the events of each file provider root apart", async () => {
		broadcastFsEvent("/ws", { relPath: "docs/a.md", kind: { type: "modified" } });
		broadcastFsEvent("/app-data", { relPath: "docs/a.md", kind: { type: "modified" } });
		broadcastFsEvent("/ws", { relPath: "docs/b.md", kind: { type: "created" } });
		await flushed();

		expect(received.map(({ root, events }) => [root, events.map((e) => e.relPath)])).toEqual([
			["/ws", ["docs/a.md", "docs/b.md"]],
			["/app-data", ["docs/a.md"]],
		]);
	});

	test("no-op when BroadcastChannel undefined", () => {
		const original = (globalThis as unknown as { BroadcastChannel?: typeof BroadcastChannel }).BroadcastChannel;
		(globalThis as unknown as { BroadcastChannel?: typeof BroadcastChannel }).BroadcastChannel = undefined;
		try {
			expect(() => broadcastFsEvent("/ws", { relPath: "x", kind: { type: "modified" } })).not.toThrow();
		} finally {
			(globalThis as unknown as { BroadcastChannel?: typeof BroadcastChannel }).BroadcastChannel = original;
		}
	});
});
