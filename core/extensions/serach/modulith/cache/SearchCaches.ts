import { type CacheEntry, CacheFile } from "@core/ContentCache/CacheFile";
import { ContentCache, categoryFolderOf, type DependencyCheck } from "@core/ContentCache/ContentCache";
import { type Dependencies, type Dependency, stableJson } from "@core/ContentCache/Dependency";
import { deleteParseCache } from "@core/ContentCache/ParseCacheStorage";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { XxHash } from "@core/Hash/Hasher";
import type { ArticleLinks } from "@core/Resource/ArticleRelations";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type UiLanguage from "@ext/localization/core/model/Language";
import type { ParsingPurpose } from "@ext/markdown/core/Parser/ParserContext/ParserContext";
import type { RemoteSearchArticle, SearchArticleItems } from "@ext/serach/modulith/SearchArticle";
import type { MaterialUsageTarget } from "@ext/serach/Searcher";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";

/**
 * What a pass takes from an article's parse; metadata and the article tree come from the live catalog. The items
 * stay in the index alone: a hit is sent without them, and holds only while the index keeps them under `itemsHash`.
 */
export interface CachedSearchArticle {
	capability?: ParsingPurpose;
	title: string;
	itemsHash?: string;
	remoteItems?: RemoteSearchArticle["items"];
	resources: string[];
	/** Includes local targets to recheck, and is absent for a cross-catalog resolution. */
	links?: ArticleLinks;
	fragmentErrors?: string[];
	materialChains?: MaterialUsageTarget["chain"][];
}

export interface ParsedSearchArticle {
	value: CachedSearchArticle;
	dependencies: Dependencies;
	materialUsagesAvailable: boolean;
}

/** One pass over a catalog: the language is the one the recipe was made with. */
export interface ParseCache {
	purpose?: ParsingPurpose;
	entries: CatalogCache;
	check: DependencyCheck;
	language: UiLanguage;
	/** Whether the hit of the article `id` is parsed again from scratch and compared with its entry. */
	watchdogChecks: (id: string) => boolean;
	/** Ids of the hits whose fresh parse differed from the entry; the fresh parse took each one's place. */
	stale: string[];
	/** Every article parsed from scratch, the cache only written: a pass after the cache was caught lying. */
	fromScratch?: boolean;
	/** The items hash the index holds each article's chunks under, taken before the pass: a hit must match it. */
	indexed?: ReadonlyMap<string, string>;
	/** Fresh results remain usable in this pass when incomplete dependencies prevent caching. */
	onParsed?: (id: string, parsed: ParsedSearchArticle) => void;
}

const FOLDER = new Path("parse-cache");
const SHARDS = 32;
export const RESIDENT_CATALOG_LIMIT = 8;

interface ResidentCatalog {
	recipe: string;
	cache: Promise<CatalogCache>;
	value?: CatalogCache;
	readers: number;
	saves: Set<Promise<void>>;
	dropping?: boolean;
	onIdle?: () => void;
}

export interface CatalogCacheLease {
	cache: CatalogCache;
	release(): Promise<void>;
}

const cacheUnavailable = () => new DefaultError(null, undefined, { messageTemplate: { key: "try-again", values: {} } });

class CacheCapacityError extends DefaultError {
	constructor() {
		super(null, undefined, { messageTemplate: { key: "try-again", values: {} } });
	}
}

interface CatalogReadSummary {
	files: Set<string>;
	props: Set<string>;
}

const summaryReads = (summary: CatalogReadSummary, paths: string[], folder: string): boolean => {
	if (paths.length) {
		for (const path of paths) {
			if (summary.files.has(path)) return true;
			const categoryFolder = categoryFolderOf(path);
			if (categoryFolder === undefined) continue;
			for (const reader of summary.props) if (reader.startsWith(categoryFolder)) return true;
		}
		return false;
	}
	const prefix = `${folder}/`;
	for (const pathsSet of [summary.files, summary.props])
		for (const path of pathsSet) if (path.startsWith(prefix)) return true;
	return false;
};

/**
 * A catalog's cache in shards by article id: a change rewrites one small file, not the catalog's, whose JSON for
 * 8 000 articles takes a second to write and blocks the process meanwhile.
 */
export class CatalogCache {
	constructor(private readonly _shards: ContentCache<CachedSearchArticle>[]) {}

	take(id: string, check: DependencyCheck): Promise<CachedSearchArticle | undefined> {
		return this._shardOf(id).take(id, check);
	}

	put(id: string, value: CachedSearchArticle, dependencies: Dependencies): void {
		this._shardOf(id).put(id, value, dependencies);
	}

	retain(ids: Set<string>): void {
		for (const shard of this._shards) shard.retain(ids);
	}

	dependenciesOf(id: string): Dependency[] | undefined {
		return this._shardOf(id).dependenciesOf(id);
	}

	dependentsOf(paths: string[]): string[] {
		return this._shards.flatMap((shard) => shard.dependentsOf(paths));
	}

	readsUnder(folder: string): boolean {
		return this._shards.some((shard) => shard.readsUnder(folder));
	}

	readSummary(): CatalogReadSummary {
		const files = new Set<string>();
		const props = new Set<string>();
		for (const shard of this._shards) {
			const paths = shard.readPaths();
			for (const file of paths.files) files.add(file);
			for (const prop of paths.props) props.add(prop);
		}
		return { files, props };
	}

	entries(): Map<string, CacheEntry<CachedSearchArticle>> {
		return new Map(this._shards.flatMap((shard) => [...shard.entries()]));
	}

	async saveTo(files: CacheFile[], recipe: string): Promise<void> {
		const results = await Promise.allSettled(this._shards.map((shard, i) => shard.saveTo(files[i], recipe)));
		for (const result of results) if (result.status === "rejected") throw result.reason;
	}

	get dirty(): boolean {
		return this._shards.some((shard) => shard.dirty);
	}

	private _shardOf(id: string): ContentCache<CachedSearchArticle> {
		return this._shards[XxHash.xxhash.h32(id) % SHARDS];
	}
}

/**
 * The parse caches of a workspace's catalogs, in the index folder. Without storage, as for a static site whose
 * index is published as it is, they live only as long as the process.
 */
export class SearchCaches {
	private readonly _loaded = new Map<string, ResidentCatalog>();
	private readonly _evictedDeps = new Map<string, CatalogReadSummary>();
	private readonly _files = new Map<string, CacheFile[]>();
	private readonly _dropping = new Map<string, Promise<void>>();
	private _droppingAll: Promise<void> | undefined;
	private _retrying: Promise<void> | undefined;

	constructor(private readonly _storage: FileProvider | undefined) {}

	/** A recipe other than the one the cache was read with makes every entry stale: the cache starts empty. */
	cacheOf(wsPath: WorkspacePath, catalogName: string, recipe: string): Promise<CatalogCache> {
		const id = key(wsPath, catalogName);
		if (this._droppingAll || this._dropping.has(id)) return Promise.reject(cacheUnavailable());
		const loaded = this._loaded.get(id);
		if (loaded?.recipe === recipe) {
			this._loaded.delete(id);
			this._loaded.set(id, loaded);
			return loaded.cache;
		}
		if (loaded) {
			if (loaded.readers || loaded.saves.size || !loaded.value) return Promise.reject(cacheUnavailable());
			this._forget(id, loaded);
		}
		if (this._loaded.size >= RESIDENT_CATALOG_LIMIT) {
			const idle = [...this._loaded].find(
				([, entry]) =>
					entry.value &&
					!entry.readers &&
					!entry.saves.size &&
					!entry.dropping &&
					(!this._storage || !entry.value.dirty),
			);
			if (!idle) return Promise.reject(new CacheCapacityError());
			const [idleId, idleEntry] = idle;
			if (idleEntry.value) this._evictedDeps.set(idleId, idleEntry.value.readSummary());
			this._forget(idleId, idleEntry);
		}

		const cache: Promise<CatalogCache> = this._read(wsPath, catalogName, recipe).then(
			(value) => {
				entry.value = value;
				this._evictedDeps.delete(id);
				return value;
			},
			(error) => {
				this._forget(id, entry);
				throw error;
			},
		);
		const entry: ResidentCatalog = { recipe, cache, readers: 0, saves: new Set() };
		this._loaded.set(id, entry);
		return cache;
	}

	/** The cache a pass under `recipe` reads, unless one under another recipe is loaded: that one is left in place. */
	cacheUnder(
		wsPath: WorkspacePath,
		catalogName: string,
		recipe: string,
	): Promise<CatalogCache | undefined> | undefined {
		const id = key(wsPath, catalogName);
		if (this._droppingAll || this._dropping.has(id)) return undefined;
		const loaded = this._loaded.get(id);
		if (loaded && loaded.recipe !== recipe) return undefined;
		return this.cacheOf(wsPath, catalogName, recipe).catch(async (error) => {
			if (!(error instanceof CacheCapacityError)) throw error;
			await this._retryIdleSaves();
			if (this._droppingAll || this._dropping.has(id)) return undefined;
			const current = this._loaded.get(id);
			if (current && current.recipe !== recipe) return undefined;
			return this.cacheOf(wsPath, catalogName, recipe).catch((retryError) => {
				if (retryError instanceof CacheCapacityError) return undefined;
				throw retryError;
			});
		});
	}

	async acquire(wsPath: WorkspacePath, catalogName: string, recipe: string): Promise<CatalogCacheLease> {
		try {
			return await this._acquire(wsPath, catalogName, recipe);
		} catch (error) {
			if (!(error instanceof CacheCapacityError)) throw error;
			await this._retryIdleSaves();
			return this._acquire(wsPath, catalogName, recipe);
		}
	}

	private _retryIdleSaves(): Promise<void> {
		this._retrying ??= Promise.allSettled(
			[...this._loaded]
				.filter(([, entry]) => entry.value?.dirty && !entry.readers && !entry.saves.size && !entry.dropping)
				.map(([id]) => {
					const [wsPath, catalogName] = id.split("\n");
					return this.save(wsPath, catalogName);
				}),
		)
			.then(() => undefined)
			.finally(() => {
				this._retrying = undefined;
			});
		return this._retrying;
	}

	private async _acquire(wsPath: WorkspacePath, catalogName: string, recipe: string): Promise<CatalogCacheLease> {
		const cache = this.cacheOf(wsPath, catalogName, recipe);
		const entry = this._loaded.get(key(wsPath, catalogName));
		if (!entry || entry.cache !== cache) {
			await cache;
			throw cacheUnavailable();
		}
		entry.readers++;
		let releasing: Promise<void>;
		const release = () => (releasing ??= this._release(wsPath, catalogName, entry));
		try {
			return { cache: await cache, release };
		} catch (error) {
			entry.readers--;
			if (!entry.readers) entry.onIdle?.();
			throw error;
		}
	}

	async save(wsPath: WorkspacePath, catalogName: string): Promise<void> {
		const loaded = this._loaded.get(key(wsPath, catalogName));
		if (!loaded || !this._storage || loaded.dropping) return;
		const saving = loaded.cache.then((cache) => cache.saveTo(this._filesOf(wsPath, catalogName), loaded.recipe));
		loaded.saves.add(saving);
		try {
			await saving;
		} finally {
			loaded.saves.delete(saving);
		}
	}

	private async _release(wsPath: WorkspacePath, catalogName: string, entry: ResidentCatalog): Promise<void> {
		try {
			await this.save(wsPath, catalogName);
		} finally {
			entry.readers--;
			if (!entry.readers) entry.onIdle?.();
		}
	}

	private _forget(id: string, entry: ResidentCatalog): void {
		if (this._loaded.get(id) !== entry) return;
		this._loaded.delete(id);
		this._files.delete(id);
	}

	/**
	 * Catalogs of the workspace read in this process whose entries read one of `paths`, or anything in `folder` when
	 * no paths are known. Evicted catalogs are checked via their lightweight dependency summaries without disk I/O.
	 */
	async catalogsReading(wsPath: WorkspacePath, paths: string[], folder: string): Promise<string[]> {
		const found = new Set<string>();
		for (const [id, summary] of this._evictedDeps) {
			const [ws, catalogName] = id.split("\n");
			if (ws !== wsPath) continue;
			if (summaryReads(summary, paths, folder)) found.add(catalogName);
		}
		for (const [id, { cache }] of [...this._loaded]) {
			const [ws, catalogName] = id.split("\n");
			if (ws !== wsPath) continue;
			const entries = await cache;
			if (paths.length ? entries.dependentsOf(paths).length : entries.readsUnder(folder)) found.add(catalogName);
		}
		return [...found];
	}

	drop(wsPath: WorkspacePath, catalogName: string): Promise<void> {
		if (this._droppingAll) return this._droppingAll;
		return this._dropEntry(wsPath, catalogName);
	}

	private _dropEntry(wsPath: WorkspacePath, catalogName: string): Promise<void> {
		const id = key(wsPath, catalogName);
		this._evictedDeps.delete(id);
		const pending = this._dropping.get(id);
		if (pending) return pending;
		const entry = this._loaded.get(id);
		if (entry) entry.dropping = true;
		const dropping = Promise.resolve().then(async () => {
			try {
				if (entry) {
					if (entry.readers)
						await new Promise<void>((resolve) => {
							entry.onIdle = resolve;
						});
					await Promise.allSettled([entry.cache, ...entry.saves]);
					this._forget(id, entry);
				}
				const folder = this._folderOf(wsPath, catalogName);
				if (this._storage) {
					await deleteParseCache(this._storage.rootPath.join(folder).value, true);
					if (await this._storage.exists(folder)) await this._storage.delete(folder);
				}
			} finally {
				this._dropping.delete(id);
			}
		});
		this._dropping.set(id, dropping);
		return dropping;
	}

	/** Every catalog's cache, of every workspace: one entry caught lying speaks for the parse of the whole build. */
	dropAll(): Promise<void> {
		if (this._droppingAll) return this._droppingAll;
		this._evictedDeps.clear();
		const dropping = Promise.resolve().then(async () => {
			try {
				const pending = [...this._dropping.values()];
				const loaded = [...this._loaded.keys()].map((id) => {
					const [wsPath, catalogName] = id.split("\n");
					return this._dropEntry(wsPath, catalogName);
				});
				await Promise.allSettled([...pending, ...loaded]);
				if (!this._storage) return;
				await deleteParseCache(this._storage.rootPath.join(FOLDER).value, true);
				if (await this._storage.exists(FOLDER)) await this._storage.delete(FOLDER);
			} finally {
				this._droppingAll = undefined;
			}
		});
		this._droppingAll = dropping;
		return dropping;
	}

	private async _read(wsPath: WorkspacePath, catalogName: string, recipe: string): Promise<CatalogCache> {
		if (!this._storage) return new CatalogCache(Array.from({ length: SHARDS }, () => new ContentCache()));
		const shards = await Promise.all(
			this._filesOf(wsPath, catalogName).map(
				async (file) => new ContentCache(await file.read<CachedSearchArticle>(recipe)),
			),
		);
		return new CatalogCache(shards);
	}

	/** One `CacheFile` a shard, so that its writes queue up. */
	private _filesOf(wsPath: WorkspacePath, catalogName: string): CacheFile[] {
		const id = key(wsPath, catalogName);
		const known = this._files.get(id);
		if (known) return known;
		const folder = this._folderOf(wsPath, catalogName);
		const files = Array.from(
			{ length: SHARDS },
			(_, i) => new CacheFile(this._storage, folder.join(new Path(`${i}.json`))),
		);
		this._files.set(id, files);
		return files;
	}

	private _folderOf(wsPath: WorkspacePath, catalogName: string): Path {
		return FOLDER.join(new Path(XxHash.xxhash.h64ToString(key(wsPath, catalogName))));
	}
}

const key = (wsPath: WorkspacePath, catalogName: string) => `${wsPath}\n${catalogName}`;

export const toCached = (
	title: string,
	items: SearchArticleItems | undefined,
	remoteItems: RemoteSearchArticle["items"] | undefined,
	resources: Path[],
	fragmentErrors?: string[],
	materialChains?: MaterialUsageTarget["chain"][],
	capability: ParsingPurpose = "fulltext",
	links?: ArticleLinks,
): CachedSearchArticle => ({
	capability,
	title,
	itemsHash: items && itemsHashOf(items),
	remoteItems,
	resources: resources.map((resource) => resource.value),
	links,
	fragmentErrors,
	materialChains,
});

export const itemsHashOf = (items: SearchArticleItems): string =>
	XxHash.xxhash.h64ToString(stableJson({ ...items, ids: [...items.ids] }));
