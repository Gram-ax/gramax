import type { FsEventPayload, WatchBatchStats } from "@ext/Watchers/FsEvent";
import { MAX_LISTED } from "@ext/Watchers/fsEventsSummary";
import type { Attributes } from "@opentelemetry/api";

type ReceivedPayload = { id: number; stats: WatchBatchStats; receivedAt: number };
type Pause = { command: string; startedAt: number; durationMs?: number };
type SettledPause = Pause & { durationMs: number };

const NO_STATS: WatchBatchStats = {
	seq: 0,
	raw: 0,
	excluded: 0,
	outsideRoot: 0,
	unmapped: 0,
	renamesCoalesced: 0,
	duplicates: 0,
	rescan: false,
	emitted: 0,
};

/**
 * Remembers what a batch went through before it is flushed — which watcher payloads it was built from and
 * which commands held it back — so the flush can log it as one record.
 */
export default class FsEventsBatchLog {
	private _payloads: ReceivedPayload[] = [];
	private _pauses: Pause[] = [];

	payloadReceived(payload: FsEventPayload, receivedAt = Date.now()): void {
		// A native module older than this page sends no stats; logging must not cost the batch.
		this._payloads.push({ id: payload.id, stats: payload.stats ?? NO_STATS, receivedAt });
	}

	pauseStarted(command: string, at = Date.now()): void {
		this._pauses.push({ command, startedAt: at });
	}

	pauseSettled(command: string, at = Date.now()): void {
		const pause = this._pauses.find((p) => p.command === command && p.durationMs === undefined);
		if (!pause) return;
		// A pause that ended with nothing queued held nothing back.
		if (!this._payloads.length) {
			this._pauses.splice(this._pauses.indexOf(pause), 1);
			return;
		}
		pause.durationMs = at - pause.startedAt;
	}

	/** Hands over everything recorded since the previous batch and forgets it. */
	takeBatch(flushStartedAt = Date.now()): Attributes {
		const payloads = this._payloads;
		const settled = this._pauses.filter(isSettled);
		this._payloads = [];
		this._pauses = this._pauses.filter((p) => !isSettled(p));
		return summarizeBatch(payloads, settled, flushStartedAt);
	}
}

const isSettled = (pause: Pause): pause is SettledPause => pause.durationMs !== undefined;

export const summarizeBatch = (
	payloads: ReceivedPayload[],
	pauses: SettledPause[],
	flushStartedAt: number,
): Attributes => {
	const sum = (pick: (stats: WatchBatchStats) => number) => payloads.reduce((acc, p) => acc + pick(p.stats), 0);

	return {
		"fs.watcherIds": [...new Set(payloads.map((p) => p.id))].slice(0, MAX_LISTED),
		"fs.payloads": payloads.length,
		// `<watcher id>:<seq>`: a gap in one watcher's numbers is a payload lost between Rust and the page.
		"fs.rust.seq": payloads.map((p) => `${p.id}:${p.stats.seq}`).slice(0, MAX_LISTED),
		"fs.rust.raw": sum((s) => s.raw),
		"fs.rust.excluded": sum((s) => s.excluded),
		"fs.rust.outsideRoot": sum((s) => s.outsideRoot),
		"fs.rust.unmapped": sum((s) => s.unmapped),
		"fs.rust.renamesCoalesced": sum((s) => s.renamesCoalesced),
		"fs.rust.duplicates": sum((s) => s.duplicates),
		"fs.rust.rescan": payloads.some((p) => p.stats.rescan),
		"fs.queuedMs": payloads.length ? flushStartedAt - payloads[0].receivedAt : 0,
		"fs.pausedBy": pauses.map((p) => p.command).slice(0, MAX_LISTED),
		"fs.pausedMs": pauses.map((p) => p.durationMs).slice(0, MAX_LISTED),
	};
};
