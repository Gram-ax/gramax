import type { ByteSpan } from "./range";

export type WindowOpening<R> =
	| { kind: "body"; span: ByteSpan; body: ReadableStream<Uint8Array> }
	| { kind: "refused"; reason: R };

export type OpenWindow<R> = (span: ByteSpan, signal: AbortSignal) => Promise<WindowOpening<R>>;

export interface WindowHold {
	release(): void;
	abandon(): void;
}

// Chunks handed to a response are copies: a runtime may transfer the buffer it writes, and the window is shared.
const MAX_CHUNK_BYTES = 256 * 1024;

export class MediaWindow<R> {
	readonly opened: Promise<WindowOpening<R>>;
	end: number;
	received = 0;
	lastUsed: number;
	private _buffer: Uint8Array | null = null;
	private _state: "opening" | "filling" | "done" | "failed" = "opening";
	private _failure: unknown = null;
	private _interested = 0;
	private readonly _waiters = new Set<() => void>();
	private readonly _abort = new AbortController();

	constructor(
		readonly key: string,
		readonly start: number,
		plannedEnd: number,
		open: OpenWindow<R>,
		now: number,
	) {
		this.end = plannedEnd;
		this.lastUsed = now;
		this.opened = open({ start, end: plannedEnd }, this._abort.signal).then((opening) => this._begin(opening));
	}

	get bytes(): number {
		if (this._state === "failed") return 0;
		return this._buffer?.byteLength ?? this.end - this.start + 1;
	}

	get isBusy(): boolean {
		return this._interested > 0 || this._state === "opening" || this._state === "filling";
	}

	get isUsable(): boolean {
		return this._state !== "failed";
	}

	covers(offset: number): boolean {
		const isCancelling = this._abort.signal.aborted && (this._state === "opening" || this._state === "filling");
		return this.isUsable && !isCancelling && offset >= this.start && offset <= this.end;
	}

	hold(): WindowHold {
		this._interested++;
		let released = false;
		const release = () => {
			if (released) return false;
			released = true;
			this._interested--;
			return true;
		};
		return {
			release: () => void release(),
			abandon: () => {
				if (release()) this._cancelIfAbandoned();
			},
		};
	}

	read(from: number, to: number, hold: WindowHold, now: number): ReadableStream<Uint8Array> {
		this.lastUsed = now;
		let position = from;
		let finished = false;
		const finish = (cancelled: boolean) => {
			if (finished) return;
			finished = true;
			if (cancelled) hold.abandon();
			else hold.release();
		};

		return new ReadableStream<Uint8Array>({
			pull: async (controller) => {
				while (position > this.start + this.received - 1 && this._state === "filling")
					await this._waitForBytes();

				const available = this.start + this.received - 1;
				if (position > available) {
					finish(false);
					controller.error(this._failure ?? new Error("media window ended before the requested bytes"));
					return;
				}
				const last = Math.min(to, available, position + MAX_CHUNK_BYTES - 1);
				controller.enqueue(this._buffer.slice(position - this.start, last - this.start + 1));
				position = last + 1;
				if (position > to) {
					controller.close();
					finish(false);
				}
			},
			cancel: () => finish(true),
		});
	}

	private _cancelIfAbandoned() {
		if (this._interested === 0 && (this._state === "opening" || this._state === "filling")) this._abort.abort();
	}

	private _begin(opening: WindowOpening<R>): WindowOpening<R> {
		if (opening.kind === "refused") {
			this._fail(opening.reason);
			return opening;
		}
		this.end = opening.span.end;
		this._buffer = new Uint8Array(opening.span.end - opening.span.start + 1);
		this._state = "filling";
		void this._fill(opening.body);
		return opening;
	}

	private async _fill(body: ReadableStream<Uint8Array>) {
		const reader = body.getReader();
		try {
			for (;;) {
				const { done, value } = await reader.read();
				if (done) break;
				const room = this._buffer.byteLength - this.received;
				if (value.byteLength > room) throw new Error("host sent more bytes than the range it answered");
				this._buffer.set(value, this.received);
				this.received += value.byteLength;
				this._notify();
			}
			this._settle(null);
		} catch (error) {
			void reader.cancel().catch(() => undefined);
			this._settle(error);
		}
	}

	private _settle(error: unknown) {
		if (this.received === 0) return this._fail(error ?? new Error("host sent no bytes"));
		this.end = this.start + this.received - 1;
		this._buffer = this._buffer.byteLength === this.received ? this._buffer : this._buffer.slice(0, this.received);
		this._failure = error;
		this._state = "done";
		this._notify();
	}

	private _fail(reason: unknown) {
		this._failure = reason;
		this._buffer = null;
		this._state = "failed";
		this._notify();
	}

	private _waitForBytes(): Promise<void> {
		return new Promise((resolve) => this._waiters.add(resolve));
	}

	private _notify() {
		const waiters = [...this._waiters];
		this._waiters.clear();
		for (const resolve of waiters) resolve();
	}
}

export class MediaWindows<R> {
	private _windows: MediaWindow<R>[] = [];

	constructor(
		private readonly _windowBytes: number,
		private readonly _budgetBytes: number,
	) {}

	acquire(
		key: string,
		offset: number,
		size: number,
		open: OpenWindow<R>,
		now: number,
	): ({ window: MediaWindow<R> } & WindowHold) | null {
		this._windows = this._windows.filter((window) => window.isUsable);
		const existing = this._windows.find((window) => window.key === key && window.covers(offset));
		if (existing) {
			existing.lastUsed = now;
			return { window: existing, ...existing.hold() };
		}

		const end = Math.min(size - 1, offset + this._windowBytes - 1);
		if (!this._makeRoom(end - offset + 1)) return null;
		const window = new MediaWindow(key, offset, end, open, now);
		const hold = window.hold();
		this._windows.push(window);
		return { window, ...hold };
	}

	private _usedBytes(): number {
		return this._windows.reduce((sum, window) => sum + window.bytes, 0);
	}

	private _makeRoom(bytes: number): boolean {
		const idle = this._windows.filter((window) => !window.isBusy).sort((a, b) => a.lastUsed - b.lastUsed);
		for (const window of idle) {
			if (this._usedBytes() + bytes <= this._budgetBytes) break;
			this._remove(window);
		}
		return this._usedBytes() + bytes <= this._budgetBytes;
	}

	private _remove(window: MediaWindow<R>) {
		const index = this._windows.indexOf(window);
		if (index !== -1) this._windows.splice(index, 1);
	}
}
