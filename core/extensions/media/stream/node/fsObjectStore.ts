import { createHash, randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { type FileHandle, mkdir, open, readdir, rename, rm, stat, utimes } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import type { MediaStreamConfig } from "../config";
import type { MediaObjectCache, MediaObjectFile, MediaObjectWriter } from "../objects";
import { isMediaOid } from "../ticket";

export interface FsObjectStoreOptions {
	dir: string;
	maxBytes: number;
	now?: () => number;
	protectMs?: number;
}

const STALE_PART_MS = 60 * 60 * 1000;

const sha256OfFile = (path: string): Promise<string> =>
	new Promise((resolve, reject) => {
		const hash = createHash("sha256");
		createReadStream(path)
			.on("data", (chunk) => hash.update(chunk))
			.on("end", () => resolve(hash.digest("hex")))
			.on("error", reject);
	});

class FsObjectStore implements MediaObjectCache {
	private readonly _objects = new Map<string, { size: number; usedAt: number }>();
	private _reserved = 0;

	constructor(
		private readonly _dir: string,
		private readonly _maxBytes: number,
		private readonly _now: () => number,
		private readonly _protectMs: number,
	) {}

	async load() {
		await mkdir(this._dir, { recursive: true });
		for (const shard of await readdir(this._dir)) {
			const shardDir = join(this._dir, shard);
			if (!(await stat(shardDir)).isDirectory()) continue;
			for (const name of await readdir(shardDir)) {
				const path = join(shardDir, name);
				const info = await stat(path);
				const isStalePart = name.endsWith(".part") && this._now() - info.mtimeMs > STALE_PART_MS;
				if (isStalePart) await rm(path, { force: true });
				else if (isMediaOid(name)) this._objects.set(name, { size: info.size, usedAt: info.mtimeMs });
			}
		}
	}

	async get(oid: string): Promise<MediaObjectFile | null> {
		const entry = this._objects.get(oid);
		if (!entry) return null;
		const path = this._path(oid);
		entry.usedAt = this._now();
		try {
			await utimes(path, entry.usedAt / 1000, entry.usedAt / 1000);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
			this._objects.delete(oid);
			return null;
		}
		// Not `openAsBlob`: Node fails the read of a file Blob, a running one too, once the file's mtime changes.
		return {
			size: entry.size,
			slice: (start, end) =>
				Readable.toWeb(
					createReadStream(path, { start, end: end - 1 }),
				) as unknown as ReadableStream<Uint8Array>,
		};
	}

	async create(oid: string, size: number): Promise<MediaObjectWriter | { refused: "too_large" | "no_space" }> {
		if (size > this._maxBytes) return { refused: "too_large" };
		// Claimed before the first await, so concurrent downloads see each other's reservations.
		this._reserved += size;
		if (!(await this._makeRoom())) {
			this._reserved -= size;
			return { refused: "no_space" };
		}

		const final = this._path(oid);
		const part = `${final}.${randomBytes(6).toString("hex")}.part`;
		let handle: FileHandle;
		try {
			await mkdir(join(this._dir, oid.slice(0, 2)), { recursive: true });
			handle = await open(part, "w");
		} catch (error) {
			this._reserved -= size;
			throw error;
		}

		let settled = false;
		const settle = async (keep: boolean) => {
			if (settled) return;
			settled = true;
			this._reserved -= size;
			await handle.close().catch(() => undefined);
			if (!keep) await rm(part, { force: true });
		};

		return {
			write: async (chunk) => {
				await handle.write(chunk);
			},
			commit: async () => {
				await handle.close();
				if ((await sha256OfFile(part)) !== oid) {
					await settle(false);
					return false;
				}
				await rename(part, final);
				await settle(true);
				this._objects.set(oid, { size, usedAt: this._now() });
				return true;
			},
			abort: () => settle(false),
		};
	}

	private _usedBytes(): number {
		let used = this._reserved;
		for (const { size } of this._objects.values()) used += size;
		return used;
	}

	private async _makeRoom(): Promise<boolean> {
		const protectedSince = this._now() - this._protectMs;
		const evictable = [...this._objects.entries()]
			.filter(([, entry]) => entry.usedAt < protectedSince)
			.sort(([, a], [, b]) => a.usedAt - b.usedAt);
		for (const [oid] of evictable) {
			if (this._usedBytes() <= this._maxBytes) break;
			this._objects.delete(oid);
			await rm(this._path(oid), { force: true });
		}
		return this._usedBytes() <= this._maxBytes;
	}

	private _path(oid: string): string {
		return join(this._dir, oid.slice(0, 2), oid);
	}
}

export const createFsObjectStore = async ({
	dir,
	maxBytes,
	now = Date.now,
	protectMs = 5 * 60 * 1000,
}: FsObjectStoreOptions): Promise<MediaObjectCache> => {
	const store = new FsObjectStore(dir, maxBytes, now, protectMs);
	await store.load();
	return store;
};

// No fallback to the temp directory: the stacks mount `/tmp` as tmpfs, so cached videos would sit in memory.
export const createConfiguredObjectStore = async (
	{ cacheDir, cacheMaxBytes }: Pick<MediaStreamConfig, "cacheDir" | "cacheMaxBytes">,
	onError: (error: unknown) => void,
): Promise<MediaObjectCache | undefined> => {
	if (!cacheDir) return undefined;
	try {
		return await createFsObjectStore({ dir: cacheDir, maxBytes: cacheMaxBytes });
	} catch (error) {
		onError(error);
		return undefined;
	}
};
