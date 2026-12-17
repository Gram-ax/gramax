import type { Dependency } from "@core/ContentCache/Dependency";
import { readParseCache, writeParseCache } from "@core/ContentCache/ParseCacheStorage";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { XxHash } from "@core/Hash/Hasher";

/** `value` goes to the file as JSON: a `Set`, a `Map` or a `Path` in it is the caller's to convert. */
export interface CacheEntry<T> {
	value: T;
	dependencies: Dependency[];
}

const FORMAT = 1;

/**
 * One cache in one file: the checksum on the first line, the JSON body after it. Whatever does not check out —
 * a torn write, a format or recipe of another version — reads as an empty cache.
 */
export class CacheFile {
	private _writing: Promise<void> = Promise.resolve();

	constructor(
		private readonly _fp: FileProvider,
		private readonly _path: Path,
	) {}

	async read<T>(recipe: string): Promise<Map<string, CacheEntry<T>>> {
		try {
			const cached = await readParseCache(this._fp.rootPath.join(this._path).value);
			const text = cached ?? (await this._fp.read(this._path));
			if (!text) return new Map();
			const newline = text.indexOf("\n");
			const body = text.slice(newline + 1);
			if (newline < 0 || text.slice(0, newline) !== checksum(body)) return new Map();
			const parsed = JSON.parse(body);
			if (parsed?.format !== FORMAT || parsed.recipe !== recipe) return new Map();
			return new Map(Object.entries(parsed.entries as Record<string, CacheEntry<T>>));
		} catch {
			return new Map();
		}
	}

	/** Writes beside the file and moves it in place, one write at a time, so a reader never meets half of one. */
	write<T>(recipe: string, entries: Map<string, CacheEntry<T>>): Promise<void> {
		const write = this._writing.then(() => this._write(recipe, entries));
		this._writing = write.catch(() => undefined);
		return write;
	}

	private async _write<T>(recipe: string, entries: Map<string, CacheEntry<T>>) {
		const body = JSON.stringify({ format: FORMAT, recipe, entries: Object.fromEntries(entries) });
		const encoded = `${checksum(body)}
${body}`;
		if (await writeParseCache(this._fp.rootPath.join(this._path).value, encoded)) {
			if (await this._fp.exists(this._path)) await this._fp.delete(this._path);
			return;
		}
		const draft = new Path(`${this._path.value}.${Date.now()}-${Math.random().toString(36).slice(2)}.draft`);
		await this._fp.write(draft, encoded);
		try {
			await this._fp.move(draft, this._path);
		} catch (error) {
			await this._fp.delete(draft).catch(() => undefined);
			throw error;
		}
	}
}

const checksum = (body: string) => XxHash.xxhash.h64ToString(body);
