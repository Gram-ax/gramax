import { addEvent, Level } from "@ext/loggers/opentelemetry";
import { BROADCAST_CHANNEL_NAME, type FsEventBroadcast, type FsEventDto } from "@ext/Watchers/FsEvent";

let channel: BroadcastChannel | undefined;
let pending = new Map<string, FsEventDto[]>();
let flushScheduled = false;

export const broadcastFsEvent = (root: string, event: FsEventDto): void => {
	if (typeof BroadcastChannel === "undefined") return;
	if (!channel) {
		channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
		// In Node (cli, ssr) BroadcastChannel ref's the event loop and keeps the process alive.
		// Webs don't expose unref, so guard the call.
		(channel as unknown as { unref?: () => void }).unref?.();
	}
	if (!pending.has(root)) pending.set(root, []);
	pending.get(root).push(event);
	addEvent("fs-broadcast-queue", Level.Internal, { kind: event.kind.type, relPath: event.relPath });
	if (flushScheduled) return;
	flushScheduled = true;
	queueMicrotask(() => {
		const batches = pending;
		pending = new Map();
		flushScheduled = false;
		for (const [root, events] of batches) channel?.postMessage({ root, events } satisfies FsEventBroadcast);
	});
};
