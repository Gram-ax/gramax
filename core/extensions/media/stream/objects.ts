export interface MediaObjectFile {
	readonly size: number;
	slice(start: number, end: number): ReadableStream<Uint8Array>;
}

export interface MediaObjectCache {
	get(oid: string): Promise<MediaObjectFile | null>;
	create(oid: string, size: number): Promise<MediaObjectWriter | { refused: "too_large" | "no_space" }>;
}

export interface MediaObjectPull {
	get(oid: string): Promise<MediaObjectFile | null>;
	pull(oid: string, size: number): Promise<PreparationError | null>;
}

export type MediaObjectStore = MediaObjectCache | MediaObjectPull;

export interface MediaObjectWriter {
	write(chunk: Uint8Array): Promise<void>;
	commit(): Promise<boolean>;
	abort(): Promise<void>;
}

export type PreparationError = "too_large" | "no_space" | "upstream" | "corrupt";

export type Preparation =
	| { state: "preparing"; received: number; size: number }
	| { state: "ready" }
	| { state: "error"; code: PreparationError };

export type OpenObject = (
	signal: AbortSignal,
) => Promise<{ body: ReadableStream<Uint8Array>; length: number | null } | { failed: PreparationError }>;

export type Detached = (work: () => Promise<void>) => Promise<void>;

interface Entry {
	preparation: Preparation;
	until?: number;
	settled?: Promise<Preparation>;
	settle?: (preparation: Preparation) => void;
}

export interface PreparationsOptions {
	maxDownloads: number;
	idleTimeoutMs: number;
	errorTtlMs: number;
	now: () => number;
	onError: (oid: string, code: PreparationError, error?: unknown) => void;
	detached: Detached;
}

class SizeMismatch extends Error {}

const failureCode = (error: unknown): PreparationError => {
	if (error instanceof SizeMismatch) return "corrupt";
	return (error as { code?: unknown })?.code === "ENOSPC" ? "no_space" : "upstream";
};

export class ObjectPreparations {
	private readonly _entries = new Map<string, Entry>();
	private readonly _queue: (() => void)[] = [];
	private _running = 0;

	constructor(
		private readonly _store: MediaObjectStore,
		private readonly _options: PreparationsOptions,
	) {}

	async prepare(oid: string, size: number, open: OpenObject): Promise<Preparation> {
		const entry = this._entries.get(oid);
		if (entry && (entry.until === undefined || entry.until > this._options.now())) return entry.preparation;

		// Taken before the first await, so a concurrent request for the same oid does not start another download.
		const preparation: Preparation = { state: "preparing", received: 0, size };
		let settle: (preparation: Preparation) => void;
		const settled = new Promise<Preparation>((resolve) => (settle = resolve));
		this._entries.set(oid, { preparation, settled, settle });
		const cached = await this._store.get(oid).catch((error: unknown) => {
			this._settle(oid, { state: "error", code: "upstream" });
			throw error;
		});
		if (cached) {
			this._settle(oid, { state: "ready" });
			return { state: "ready" };
		}
		void this._whenSlotFree().then(() => this._options.detached(() => this._download(oid, size, open)));
		return preparation;
	}

	/** How the preparation under way settles; `null` when none is. */
	settled(oid: string): Promise<Preparation> | null {
		return this._entries.get(oid)?.settled ?? null;
	}

	private _settle(oid: string, preparation: Preparation) {
		this._entries.get(oid)?.settle?.(preparation);
		this._entries.delete(oid);
	}

	private _whenSlotFree(): Promise<void> {
		if (this._running < this._options.maxDownloads) {
			this._running++;
			return Promise.resolve();
		}
		return new Promise((resolve) => this._queue.push(resolve));
	}

	private _freeSlot() {
		const next = this._queue.shift();
		if (next) next();
		else this._running--;
	}

	private async _download(oid: string, size: number, open: OpenObject) {
		if ("pull" in this._store) return this._pull(this._store, oid, size);
		return this._fetch(this._store, oid, size, open);
	}

	private async _pull(store: MediaObjectPull, oid: string, size: number) {
		try {
			const failed = await store.pull(oid, size);
			this._finish(oid, failed ? { state: "error", code: failed } : { state: "ready" });
		} catch (error) {
			this._finish(oid, { state: "error", code: "upstream" }, error);
		} finally {
			this._freeSlot();
		}
	}

	private async _fetch(store: MediaObjectCache, oid: string, size: number, open: OpenObject) {
		const abort = new AbortController();
		let idle: ReturnType<typeof setTimeout>;
		const touch = () => {
			clearTimeout(idle);
			idle = setTimeout(() => abort.abort(new Error("host stopped sending")), this._options.idleTimeoutMs);
		};

		try {
			// The room is taken before the object is opened: an opening may bring all of it, as a git pull does.
			const writer = await store.create(oid, size);
			if ("refused" in writer) return this._finish(oid, { state: "error", code: writer.refused });

			const filled = await this._fill(oid, size, () => open(abort.signal), writer, touch).catch(
				async (error: unknown) => {
					await writer.abort();
					throw error;
				},
			);
			this._finish(oid, filled);
		} catch (error) {
			this._finish(oid, { state: "error", code: failureCode(error) }, error);
		} finally {
			clearTimeout(idle);
			this._freeSlot();
		}
	}

	private async _fill(
		oid: string,
		size: number,
		open: () => ReturnType<OpenObject>,
		writer: MediaObjectWriter,
		touch: () => void,
	): Promise<Preparation> {
		touch();
		const opened = await open();
		if ("failed" in opened) {
			await writer.abort();
			return { state: "error", code: opened.failed };
		}
		if (opened.length !== null && opened.length !== size) {
			await opened.body.cancel();
			await writer.abort();
			return { state: "error", code: "corrupt" };
		}
		const verified = await this._write(oid, size, opened.body, writer, touch);
		return verified ? { state: "ready" } : { state: "error", code: "corrupt" };
	}

	private async _write(
		oid: string,
		size: number,
		body: ReadableStream<Uint8Array>,
		writer: MediaObjectWriter,
		touch: () => void,
	): Promise<boolean> {
		const progress = this._entries.get(oid).preparation as Extract<Preparation, { state: "preparing" }>;
		const reader = body.getReader();
		try {
			for (;;) {
				const { done, value } = await reader.read();
				if (done) break;
				touch();
				if (progress.received + value.byteLength > size)
					throw new SizeMismatch("host sent more than the object size");
				await writer.write(value);
				progress.received += value.byteLength;
			}
		} catch (error) {
			void reader.cancel().catch(() => undefined);
			throw error;
		}
		if (progress.received !== size) throw new SizeMismatch("host sent less than the object size");
		return writer.commit();
	}

	private _finish(oid: string, preparation: Preparation, error?: unknown) {
		this._settle(oid, preparation);
		if (preparation.state !== "error") return;
		this._options.onError(oid, preparation.code, error);
		this._dropExpiredErrors();
		this._entries.set(oid, { preparation, until: this._options.now() + this._options.errorTtlMs });
	}

	private _dropExpiredErrors() {
		const now = this._options.now();
		for (const [oid, entry] of this._entries)
			if (entry.until !== undefined && entry.until <= now) this._entries.delete(oid);
	}
}
