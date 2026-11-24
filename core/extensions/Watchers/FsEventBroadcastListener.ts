import { Level, traced } from "@ext/loggers/opentelemetry";
import { BROADCAST_CHANNEL_NAME, type FsEventBroadcast } from "@ext/Watchers/FsEvent";
import FsEventsBatcher from "@ext/Watchers/FsEventsBatcher";
import { handleBroadcastFsEvents } from "@ext/Watchers/FsEventsHandler";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";

/** Web only: desktop gets the same events from its file watcher. The channel delivers this tab's own writes too. */
export const listenBroadcastFsEvents = (wm: WorkspaceManager): (() => void) => {
	const batcher = new FsEventsBatcher<FsEventBroadcast>((broadcasts) =>
		traced("fs-broadcast-apply", { level: Level.Internal }, async () => {
			const workspace = wm.maybeCurrent();
			if (!workspace) return;

			const root = workspace.getFileProvider().rootPath.value;
			const events = broadcasts.filter((b) => b.root === root).flatMap((b) => b.events);
			if (events.length) await handleBroadcastFsEvents(workspace, events);
		}),
	);

	const channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
	channel.onmessage = (message: MessageEvent<FsEventBroadcast>) => batcher.enqueue([message.data]);

	return () => {
		batcher.stop();
		channel.close();
	};
};
