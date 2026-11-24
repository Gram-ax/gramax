import { type CacheEntry, CacheFile } from "@core/ContentCache/CacheFile";
import { ContentCache, type DependencyCheck } from "@core/ContentCache/ContentCache";
import type { Dependencies, Dependency } from "@core/ContentCache/Dependency";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { XxHash } from "@core/Hash/Hasher";
import type UiLanguage from "@ext/localization/core/model/Language";
import type { RemoteSearchArticle, SearchArticleItems } from "@ext/serach/modulith/SearchArticle";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";

/** What a pass takes from an article's parse; metadata and the article tree come from the live catalog. */
export interface CachedSearchArticle {
	title: string;
	items?: Omit<SearchArticleItems, "ids"> & { ids: string[] };
	remoteItems?: RemoteSearchArticle["items"];
	resources: string[];
}

/** One pass over a catalog: the language is the one the recipe was made with. */
export interface ParseCache {
	entries: CatalogCache;
	check: DependencyCheck;
	language: UiLanguage;
	/** Whether a hit is parsed again from scratch and compared with its entry. */
	verifies: () => boolean;
	/** Ids of the hits whose fresh parse differed from the entry; the fresh parse took each one's place. */
	stale: string[];
	/** Every article parsed from scratch, the cache only written: a pass after the cache was caught lying. */
	fromScratch?: boolean;
}

const FOLDER = new Path("parse-cache");
const SHARDS = 32;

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

	entries(): Map<string, CacheEntry<CachedSearchArticle>> {
		return new Map(this._shards.flatMap((shard) => [...shard.entries()]));
	}

	async saveTo(files: CacheFile[], recipe: string): Promise<void> {
		await Promise.all(this._shards.map((shard, i) => shard.saveTo(files[i], recipe)));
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
	private readonly _loaded = new Map<string, { recipe: string; cache: Promise<CatalogCache> }>();
	private readonly _files = new Map<string, CacheFile[]>();

	constructor(private readonly _storage: FileProvider | undefined) {}

	/** A recipe other than the one the cache was read with makes every entry stale: the cache starts empty. */
	cacheOf(wsPath: WorkspacePath, catalogName: string, recipe: string): Promise<CatalogCache> {
		const id = key(wsPath, catalogName);
		const loaded = this._loaded.get(id);
		if (loaded?.recipe === recipe) return loaded.cache;

		const cache = this._read(wsPath, catalogName, recipe);
		this._loaded.set(id, { recipe, cache });
		return cache;
	}

	async save(wsPath: WorkspacePath, catalogName: string): Promise<void> {
		const loaded = this._loaded.get(key(wsPath, catalogName));
		if (loaded && this._storage)
			await (await loaded.cache).saveTo(this._filesOf(wsPath, catalogName), loaded.recipe);
	}

	/**
	 * Catalogs of the workspace read in this process whose entries read one of `paths`, or anything in `folder` when
	 * no paths are known. A catalog not read yet checks every entry on its first pass anyway.
	 */
	async catalogsReading(wsPath: WorkspacePath, paths: string[], folder: string): Promise<string[]> {
		const found: string[] = [];
		for (const [id, { cache }] of this._loaded) {
			const [ws, catalogName] = id.split("\n");
			if (ws !== wsPath) continue;
			const entries = await cache;
			if (paths.length ? entries.dependentsOf(paths).length : entries.readsUnder(folder)) found.push(catalogName);
		}
		return found;
	}

	async drop(wsPath: WorkspacePath, catalogName: string): Promise<void> {
		this._loaded.delete(key(wsPath, catalogName));
		const folder = this._folderOf(wsPath, catalogName);
		if (this._storage && (await this._storage.exists(folder))) await this._storage.delete(folder);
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
): CachedSearchArticle => ({
	title,
	items: items && { ...items, ids: [...items.ids] },
	remoteItems,
	resources: resources.map((resource) => resource.value),
});

export const itemsOf = ({ items }: CachedSearchArticle): SearchArticleItems | undefined =>
	items && { ...items, ids: new Set(items.ids) };
