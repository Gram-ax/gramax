import { deleteParseCache, readParseCache, writeParseCache } from "@core/ContentCache/ParseCacheStorage";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import { RwLock } from "@core/utils/rwlock";
import Cache from "@ext/cache/Cache";

export class CommentCacheFile {
	private static _locks = new Map<string, RwLock>();

	private readonly _cache: Cache;

	constructor(
		fp: FileProvider,
		catalogName: string,
		private readonly _key: string,
	) {
		this._cache = new Cache(fp, Cache.getCacheDirPath(catalogName).value);
	}

	read() {
		return this._withLock(async () => {
			const stored = await readParseCache(this.absolutePath);
			if (stored != null) return stored;
			if (await this._cache.exists(this._key)) return this._cache.get(this._key);
		});
	}

	write(data: string) {
		return this._withLock(async () => {
			if (await writeParseCache(this.absolutePath, data)) {
				if (await this._cache.exists(this._key)) await this._cache.delete(this._key);
			} else await this._cache.set(this._key, data);
		});
	}

	remove() {
		return this._withLock(async () => {
			await deleteParseCache(this.absolutePath);
			if (await this._cache.exists(this._key)) await this._cache.delete(this._key);
		});
	}

	private get absolutePath(): string {
		return this._cache.getAbsoluteKeyPath(this._key).value;
	}

	private async _withLock<T>(operation: () => Promise<T>): Promise<T> {
		const path = this.absolutePath;
		const locks = CommentCacheFile._locks;
		// Different catalog instances can share this file.
		const lock = locks.get(path) ?? new RwLock();
		locks.set(path, lock);
		const release = await lock.write();
		try {
			return await operation();
		} finally {
			release();
			if (lock.isFree()) locks.delete(path);
		}
	}
}
