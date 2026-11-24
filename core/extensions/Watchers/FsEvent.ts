export type FsEventKind =
	| { type: "created" }
	| { type: "modified" }
	| { type: "removed" }
	| { type: "renamed"; from: string }
	/** The backend dropped events. Carries no path — everything under the watch root is suspect. */
	| { type: "rescan" };

export interface FsEventDto {
	relPath: string;
	kind: FsEventKind;
}

/** What the native watcher did with one debounced batch; mirrors `WatchBatchStats` in `crates/core`. */
export interface WatchBatchStats {
	seq: number;
	raw: number;
	excluded: number;
	outsideRoot: number;
	unmapped: number;
	renamesCoalesced: number;
	duplicates: number;
	rescan: boolean;
	emitted: number;
}

/** Payload of the Tauri `fs-event`; `id` is the watcher that produced it. */
export interface FsEventPayload {
	id: number;
	events: FsEventDto[];
	stats: WatchBatchStats;
}

/** `root`: absolute path the event paths are relative to — every disk file provider broadcasts, not only the workspace one. */
export interface FsEventBroadcast {
	root: string;
	events: FsEventDto[];
}

export const BROADCAST_CHANNEL_NAME = "gramax-fs-events";
