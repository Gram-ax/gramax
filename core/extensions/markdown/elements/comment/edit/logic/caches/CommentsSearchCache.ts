import type { UnsubscribeToken } from "@core/Event/EventEmitter";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type { CommentBlock } from "@core-ui/CommentBlock";
import { logError } from "@ext/loggers/opentelemetry";
import type CommentProvider from "@ext/markdown/elements/comment/edit/logic/CommentProvider";
import {
	CommentsCacheSources,
	type CommentsEntry,
} from "@ext/markdown/elements/comment/edit/logic/caches/commentsCacheDependencies";
import { CommentCacheFile } from "./CommentCacheFile";

interface SearchableAnswer {
	content: string;
}

interface SearchableComment {
	content: string;
	answers: SearchableAnswer[];
}

type SearchableComments = Map<string, SearchableComment>;

type ArticleCacheEntry = CommentsEntry<SearchableComments>;

type CatalogCache = Map<string, ArticleCacheEntry>;

interface SerializedAnswer {
	content: string;
}

interface SerializedComment {
	content: string;
	answers: SerializedAnswer[];
}

type ArticleCacheData = CommentsEntry<[string, SerializedComment][]>;

type CacheData = Record<string, ArticleCacheData>;

export class CommentsSearchCache {
	private _cache: CommentCacheFile;
	private readonly _sources: CommentsCacheSources;
	// The emitter holds tokens weakly: a dropped one stops its listener after the next GC.
	private readonly _subscriptions: UnsubscribeToken[] = [];
	private readonly _articleSubscriptions = new WeakMap<Article, UnsubscribeToken>();
	private _load: Promise<void>;
	private _searchCache: CatalogCache = new Map();

	constructor(
		private _fp: FileProvider,
		private _catalog: Catalog,
		private _commentProvider: CommentProvider,
	) {
		this._initCatalogEvents();
		this._cache = new CommentCacheFile(this._fp, _catalog.name, "comments-search.json");
		this._sources = new CommentsCacheSources(this._fp, _catalog, _commentProvider);
	}

	async getSearchCache() {
		await this._loadCaches();
		return this._searchCache;
	}

	async updateArticle(articlePath: Path, rawComments: Record<string, CommentBlock<string>>) {
		const articleComments: SearchableComments = new Map();

		for (const [id, block] of Object.entries(rawComments)) {
			if (!this._commentProvider.isAssigned(id, articlePath)) continue;

			const commentContent = typeof block.comment?.content === "string" ? block.comment.content : "";

			const answers: SearchableAnswer[] = (block.answers ?? []).map((a) => ({
				content: typeof a.content === "string" ? a.content : "",
			}));

			articleComments.set(id, { content: commentContent, answers });
		}

		this._searchCache.set(articlePath.value, {
			comments: articleComments,
			dependencies: await this._sources.dependenciesOf(articlePath),
		});

		await this._saveCaches();
	}

	async updateCatalogFromFiles(
		articleIds: Record<string, Map<string, string>>,
		readComments: (path: Path) => Promise<Record<string, CommentBlock>>,
	) {
		await this._loadCaches();
		const searchCache: Record<string, SearchableComments> = {};
		for (const [articlePath, ids] of Object.entries(articleIds)) {
			if (this._searchCache.has(articlePath)) continue;
			const path = new Path(articlePath);
			const rawComments = await readComments(path);
			const searchableComments: SearchableComments = new Map();

			for (const id of ids.keys()) {
				const block = rawComments[id];
				if (!block?.comment) continue;
				const content = typeof block.comment.content === "string" ? block.comment.content : "";
				const answers = (block.answers ?? []).map((a) => ({
					content: typeof a.content === "string" ? a.content : "",
				}));
				searchableComments.set(id, { content, answers });
			}

			searchCache[articlePath] = searchableComments;
		}
		await this.updateCatalog(searchCache);
	}

	async updateCatalog(newSearchCache: Record<string, SearchableComments>) {
		for (const [articlePath, searchableComments] of Object.entries(newSearchCache)) {
			this._searchCache.set(articlePath, {
				comments: searchableComments,
				dependencies: await this._sources.dependenciesOf(new Path(articlePath)),
			});
		}

		await this._saveCaches();
	}

	private async _saveCaches() {
		const data: CacheData = {};

		for (const [k, entry] of this._searchCache.entries()) {
			if (!entry.dependencies) continue;
			data[k] = { comments: Array.from(entry.comments.entries()), dependencies: entry.dependencies };
		}

		await this._cache.write(JSON.stringify(data));
	}

	private _loadCaches() {
		if (!this._load) this._load = this._loadCachesFromDisk();
		return this._load;
	}

	private async _loadCachesFromDisk() {
		const searchCache = this._searchCache;
		try {
			const raw = await this._cache.read();
			if (raw === undefined || searchCache !== this._searchCache) return;
			const parsed = JSON.parse(raw || "{}") as CacheData;

			for (const [k, data] of Object.entries(parsed)) {
				const comments: SearchableComments = new Map(data.comments);
				searchCache.set(k, { comments, dependencies: data.dependencies });
			}

			await this._validateCache(searchCache);
		} catch (e) {
			logError("comments-search-cache-load-failed", e);
		}
	}

	private async _validateCache(searchCache: CatalogCache) {
		if ((await this._sources.refresh(searchCache)) && searchCache === this._searchCache) await this._saveCaches();
	}

	async invalidate() {
		this._searchCache.clear();
		this._searchCache = new Map();
		this._load = Promise.resolve();
		await this._cache.remove();
	}

	private _clearArticle(articlePath: string) {
		this._searchCache.delete(articlePath);
	}

	private async _onItemPathChanged(from: Path, to: Path) {
		if (from.compare(to)) return;
		await this._loadCaches();
		if (!this._searchCache.has(from.value)) return;

		this._clearArticle(from.value);
		await this._saveCaches();
	}

	private async _parseArticleForSearch(article: Article) {
		const articlePath = article.ref.path;
		const foundIds = new Set<string>();

		const pushArticleComment = (_mail: string, id: string) => {
			foundIds.add(id);
		};

		await article.parsedContent.read(async (p) => {
			await this._commentProvider.countCommentsRecursively(p.tree, articlePath, pushArticleComment);
		});

		const allComments = foundIds.size ? await this._commentProvider.getComments(articlePath) : {};
		const comments: Record<string, CommentBlock<string>> = {};
		for (const id of foundIds) {
			if (allComments[id]) comments[id] = allComments[id].stringifiedData as CommentBlock<string>;
		}

		await this.updateArticle(articlePath, comments);
	}

	private _initArticleEvents(article: Article) {
		if (this._articleSubscriptions.has(article)) return;
		const token = article.events.on("item-update-content", async (props) => {
			await this._loadCaches();
			const item = props.item as Article;

			this._clearArticle(item.ref.path.value);
			if (await item.parsedContent.isNull()) return;

			await this._parseArticleForSearch(item);
		});
		this._articleSubscriptions.set(article, token);
	}

	private _initCatalogEvents() {
		this._subscriptions.push(
			this._catalog.events.on("item-attached", ({ item }) => this._initArticleEvents(item as Article)),
			this._catalog.events.on("item-deleted", async ({ ref }) => {
				await this._loadCaches();
				this._clearArticle(ref.path.value);
				await this._saveCaches();
			}),
			this._catalog.events.on("item-moved", ({ from, to }) => this._onItemPathChanged(from.path, to.path)),
			this._catalog.events.on("item-props-updated", ({ ref, item }) =>
				this._onItemPathChanged(ref.path, item.ref.path),
			),
			this._catalog.events.on("checkout", () => this.invalidate()),
			this._catalog.events.on("sync", () => this.invalidate()),
		);
	}
}
