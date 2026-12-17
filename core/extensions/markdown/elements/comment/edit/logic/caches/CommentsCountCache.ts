import type { UnsubscribeToken } from "@core/Event/EventEmitter";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import { logError } from "@ext/loggers/opentelemetry";
import type CommentProvider from "@ext/markdown/elements/comment/edit/logic/CommentProvider";
import type { CommentData, PushArticleCommentFn } from "@ext/markdown/elements/comment/edit/logic/CommentProvider";
import {
	CommentsCacheSources,
	type CommentsEntry,
} from "@ext/markdown/elements/comment/edit/logic/caches/commentsCacheDependencies";
import { CommentCacheFile } from "./CommentCacheFile";

type Author = string;
type CommentHash = string;
type ArticlePath = string;
type AuthoredComments = Map<CommentHash, Author>;

type ArticleCacheData = CommentsEntry<[string, string][]>;
type ArticleCacheEntry = CommentsEntry<AuthoredComments>;

type CatalogCache = Map<ArticlePath, ArticleCacheEntry>;
type CacheData = Record<string, ArticleCacheData>;

class CommentsCountCache {
	private _cache: CommentCacheFile;
	private readonly _sources: CommentsCacheSources;
	private _load: Promise<void>;
	// The emitter holds tokens weakly: a dropped one stops its listener after the next GC.
	private readonly _subscriptions: UnsubscribeToken[] = [];
	private readonly _articleSubscriptions = new WeakMap<Article, UnsubscribeToken>();
	private _commentsCache: CatalogCache = new Map();

	constructor(
		private _fp: FileProvider,
		private _catalog: Catalog,
		private _commentProvider: CommentProvider,
	) {
		this._initCatalogEvents();
		this._cache = new CommentCacheFile(this._fp, _catalog.name, "comments-count.json");
		this._sources = new CommentsCacheSources(this._fp, _catalog, _commentProvider);
	}

	async getCommentsCache() {
		await this._loadCaches();
		return this._commentsCache;
	}

	async updateArticle(articlePath: Path, allComments: CommentData) {
		const articleCache = new Map();

		if (Object.keys(allComments).length) {
			const commentsToSave: CommentData = {};
			for (const id of Object.keys(allComments)) {
				if (!this._commentProvider.isAssigned(id, articlePath)) continue;
				commentsToSave[id] = allComments[id];
			}

			Object.entries(commentsToSave).map(([id, comment]) => {
				articleCache.set(id, comment.parsedData.comment.user.mail);
			});
		}

		this._commentsCache.set(articlePath.value, {
			comments: articleCache,
			dependencies: await this._sources.dependenciesOf(articlePath),
		});

		await this._saveCaches();
	}

	async updateCatalog(newCommentCache: Record<ArticlePath, AuthoredComments>) {
		for (const [articlePath, authoredComments] of Object.entries(newCommentCache)) {
			if (this._commentsCache.has(articlePath)) continue;
			this._commentsCache.set(articlePath, {
				comments: authoredComments,
				dependencies: await this._sources.dependenciesOf(new Path(articlePath)),
			});
		}
		await this._saveCaches();
	}

	private async _saveCaches() {
		const data: CacheData = {};
		for (const [k, set] of this._commentsCache.entries()) {
			if (!set.dependencies) continue;
			data[k] = { comments: Array.from(set.comments || []), dependencies: set.dependencies };
		}
		await this._cache.write(JSON.stringify(data));
	}

	private _loadCaches() {
		if (!this._load) this._load = this._loadCachesFromDisk();
		return this._load;
	}

	private async _loadCachesFromDisk() {
		const commentsCache = this._commentsCache;
		try {
			const raw = await this._cache.read();
			if (raw === undefined || commentsCache !== this._commentsCache) return;
			const parsed = JSON.parse(raw || "{}") as CacheData;

			for (const [k, data] of Object.entries(parsed)) {
				const comments = new Map<Author, CommentHash>(data.comments);
				commentsCache.set(k, { comments, dependencies: data.dependencies });
			}

			await this._validateCache(commentsCache);
		} catch (e) {
			logError("comments-count-cache-load-failed", e);
		}
	}

	private async _validateCache(commentsCache: CatalogCache) {
		if ((await this._sources.refresh(commentsCache)) && commentsCache === this._commentsCache)
			await this._saveCaches();
	}

	async invalidate() {
		this._commentsCache.clear();
		// A pending disk load must not fill the new cache with pre-checkout data.
		this._commentsCache = new Map();
		this._load = Promise.resolve();
		await this._cache.remove();
	}

	private _clearCommentCounts(articlePath: string) {
		this._commentsCache.delete(articlePath);
	}

	private async _onItemPathChanged(from: Path, to: Path) {
		if (from.compare(to)) return;
		await this._loadCaches();
		if (!this._commentsCache.has(from.value)) return;

		this._clearCommentCounts(from.value);
		await this._saveCaches();
	}

	private async _parseArticleForComments(article: Article) {
		const articlePath = article.ref.path;
		const newCommentCache: Map<string, string> = new Map();

		const pushArticleComment: PushArticleCommentFn = (mail, id) => {
			newCommentCache.set(id, mail);
		};

		await article.parsedContent.read(async (p) => {
			await this._commentProvider.countCommentsRecursively(p.tree, articlePath, pushArticleComment);
		});

		const comments = newCommentCache.size ? await this._commentProvider.getComments(articlePath) : {};
		await this.updateArticle(articlePath, comments);
	}

	private _initArticleEvents(article: Article) {
		if (this._articleSubscriptions.has(article)) return;
		const token = article.events.on("item-update-content", async (props) => {
			await this._loadCaches();
			const item = props.item as Article;

			this._clearCommentCounts(item.ref.path.value);
			if (await item.parsedContent.isNull()) return;

			await this._parseArticleForComments(item);
		});
		this._articleSubscriptions.set(article, token);
	}

	private _initCatalogEvents() {
		this._subscriptions.push(
			this._catalog.events.on("item-attached", ({ item }) => this._initArticleEvents(item as Article)),
			this._catalog.events.on("item-deleted", async ({ ref }) => {
				await this._loadCaches();
				this._clearCommentCounts(ref.path.value);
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

export default CommentsCountCache;
