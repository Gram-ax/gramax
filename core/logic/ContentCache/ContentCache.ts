import { CATEGORY_ROOT_FILENAMES, DOC_ROOT_FILENAMES } from "@app/config/const";
import type { CacheEntry, CacheFile } from "@core/ContentCache/CacheFile";
import { type Dependencies, type Dependency, dependencyId, propKeyParts } from "@core/ContentCache/Dependency";
import type { Fingerprints } from "@core/ContentCache/WorkspaceFingerprints";
import Path from "@core/FileProvider/Path/Path";

/**
 * One pass's look at the sources: each fingerprint is taken once, however many entries share it. A change that
 * lands during the pass is seen by the next one, so a pass must not outlive the events that came in under it.
 */
export class DependencyCheck {
	private readonly _taken = new Map<string, Promise<string | null | undefined>>();

	constructor(private readonly _fingerprintOf: Fingerprints) {}

	async holds(dependency: Dependency): Promise<boolean> {
		const id = dependencyId(dependency);
		let taken = this._taken.get(id);
		if (!taken) {
			taken = this._fingerprintOf(dependency).catch(() => undefined);
			this._taken.set(id, taken);
		}
		return (await taken) === dependency.fingerprint;
	}
}

/** Parse results by id, each given back only while every source it was built from reads the same. */
export class ContentCache<T> {
	private readonly _entries = new Map<string, CacheEntry<T>>();
	private readonly _readersOf = new Map<string, Set<string>>();
	private readonly _propReadersOf = new Map<string, Set<string>>();
	private _unsaved = false;

	constructor(entries: Map<string, CacheEntry<T>> = new Map()) {
		for (const [id, entry] of entries) this._add(id, entry);
		this._unsaved = false;
	}

	/** The stored value itself, shared with every later `take`: it must not be changed. */
	async take(id: string, check: DependencyCheck): Promise<T | undefined> {
		const entry = this._entries.get(id);
		if (!entry) return undefined;
		const holds = await Promise.all(entry.dependencies.map((dependency) => check.holds(dependency)));
		if (holds.every(Boolean)) return entry.value;
		if (this._entries.get(id) === entry) this._remove(id);
		return undefined;
	}

	put(id: string, value: T, { list, complete }: Dependencies): void {
		this._remove(id);
		if (complete) this._add(id, { value, dependencies: list });
	}

	/** The sources the entry was parsed from. */
	dependenciesOf(id: string): Dependency[] | undefined {
		return this._entries.get(id)?.dependencies;
	}

	/**
	 * Entries that read an article or a file at one of `paths`, through fragments too. A category file reaches
	 * every entry that walked props up through its folder.
	 */
	dependentsOf(paths: string[]): string[] {
		const found = new Set<string>();
		for (const path of paths) {
			for (const id of this._readersOf.get(path) ?? []) found.add(id);
			const folder = categoryFolderOf(path);
			if (folder === undefined) continue;
			for (const [reader, ids] of this._propReadersOf)
				if (reader.startsWith(folder)) for (const id of ids) found.add(id);
		}
		return [...found];
	}

	/** Whether an entry read anything in `folder`. */
	readsUnder(folder: string): boolean {
		const prefix = `${folder}/`;
		for (const index of [this._readersOf, this._propReadersOf])
			for (const [path, readers] of index) if (readers.size && path.startsWith(prefix)) return true;
		return false;
	}

	/** Drops every entry the pass did not meet. */
	retain(ids: Set<string>): void {
		for (const id of [...this._entries.keys()]) if (!ids.has(id)) this._remove(id);
	}

	entries(): Map<string, CacheEntry<T>> {
		return new Map(this._entries);
	}

	/** Writes the file when something changed since it was read or last written. */
	async saveTo(file: CacheFile, recipe: string): Promise<void> {
		if (!this._unsaved) return;
		this._unsaved = false;
		try {
			await file.write(recipe, this.entries());
		} catch (error) {
			this._unsaved = true;
			throw error;
		}
	}

	private _add(id: string, entry: CacheEntry<T>) {
		this._entries.set(id, entry);
		for (const dependency of entry.dependencies) {
			const place = this._indexOf(dependency);
			if (!place) continue;
			const [index, path] = place;
			const readers = index.get(path) ?? new Set<string>();
			readers.add(id);
			index.set(path, readers);
		}
		this._unsaved = true;
	}

	private _remove(id: string) {
		const entry = this._entries.get(id);
		if (!entry) return;
		this._entries.delete(id);
		for (const dependency of entry.dependencies) {
			const place = this._indexOf(dependency);
			if (place) place[0].get(place[1])?.delete(id);
		}
		this._unsaved = true;
	}

	private _indexOf({ kind, key }: Dependency): [Map<string, Set<string>>, string] | undefined {
		if (kind === "article" || kind === "file") return [this._readersOf, key];
		if (kind === "prop") return [this._propReadersOf, propKeyParts(key).path];
		return undefined;
	}
}

const CATEGORY_FILES: readonly string[] = [...CATEGORY_ROOT_FILENAMES, ...DOC_ROOT_FILENAMES];

const categoryFolderOf = (path: string): string | undefined => {
	const file = new Path(path);
	return CATEGORY_FILES.includes(file.nameWithExtension) ? `${file.parentDirectoryPath.value}/` : undefined;
};
