export const TREE_BLOB_BUDGET_BYTES = 256 * 1024 * 1024;
const IDLE_MS = 60 * 1000;

interface Entry {
	content: Promise<Buffer>;
	size: number;
	usedAt: number;
}

// Git has no ranged read of a blob, and a player asks a video for hundreds of ranges: one read serves them all while
// the video is watched. A portal serves no blob larger than the whole budget: it would be read for each request.
export class TreeBlobs {
	private readonly _entries = new Map<string, Entry>();

	constructor(
		private readonly _budgetBytes = TREE_BLOB_BUDGET_BYTES,
		private readonly _idleMs = IDLE_MS,
		private readonly _now: () => number = Date.now,
	) {}

	read(key: string, size: number, load: () => Promise<Buffer>): Promise<Buffer> {
		const now = this._now();
		this._dropIdle(now);
		const cached = this._entries.get(key);
		if (cached) {
			this._entries.delete(key);
			this._entries.set(key, { ...cached, usedAt: now });
			return cached.content;
		}
		if (size > this._budgetBytes) return load();

		this._makeRoom(size);
		const entry: Entry = { content: load(), size, usedAt: now };
		this._entries.set(key, entry);
		entry.content.catch(() => {
			if (this._entries.get(key)?.content === entry.content) this._entries.delete(key);
		});
		return entry.content;
	}

	private _dropIdle(now: number) {
		for (const [key, entry] of this._entries) if (now - entry.usedAt >= this._idleMs) this._entries.delete(key);
	}

	// Entries lie from the least recently used on.
	private _makeRoom(size: number) {
		let used = 0;
		for (const entry of this._entries.values()) used += entry.size;
		for (const [key, entry] of this._entries) {
			if (used + size <= this._budgetBytes) return;
			this._entries.delete(key);
			used -= entry.size;
		}
	}
}
