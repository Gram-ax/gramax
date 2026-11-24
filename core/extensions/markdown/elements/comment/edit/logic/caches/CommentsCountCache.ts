import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type FileStructure from "@core/FileStructue/FileStructure";
import { XxHash } from "@core/Hash/Hasher";
import type CommentProvider from "@ext/markdown/elements/comment/edit/logic/CommentProvider";
import type { CommentData, PushArticleCommentFn } from "@ext/markdown/elements/comment/edit/logic/CommentProvider";
import articleContentIfPresent from "@ext/markdown/elements/comment/edit/logic/caches/articleContentIfPresent";
import { CommentCacheFile } from "./CommentCacheFile";

type Author = string;
type CommentHash = string;
type ArticlePath = string;
type AuthoredComments = Map<CommentHash, Author>;

interface ArticleCache<T> {
	hash: number;
	comments: T;
}

type ArticleCacheData = ArticleCache<[string, string][]>;
type ArticleCacheEntry = ArticleCache<AuthoredComments>;

type CatalogCache = Map<ArticlePath, ArticleCacheEntry>;
type CacheData = Record<string, ArticleCacheData>;

class CommentsCountCache {
	private _cache: CommentCacheFile;
	private _load: Promise<void>;
	private _commentsCache: CatalogCache = new Map();

	constructor(
		private _fp: FileProvider,
		private _fs: FileStructure,
		private _catalog: Catalog,
		private _commentProvider: CommentProvider,
	) {
		this._initCatalogEvents();
		this._cache = new CommentCacheFile(this._fp, _catalog.name, "comments-count.json");
	}

	async getCommentsCache() {
		await this._loadCaches();
		return this._commentsCache;
	}

	async updateArticle(articlePath: Path, allComments: CommentData, content: string) {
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
			hash: await this._hashCommentContentByPath(articlePath, content),
		});

		await this._saveCaches();
	}

	async updateCatalog(newCommentCache: Record<ArticlePath, AuthoredComments>) {
		for (const [articlePath, authoredComments] of Object.entries(newCommentCache)) {
			const path = new Path(articlePath);
			const hash = await this._hashCommentContentByPath(path);

			this._commentsCache.set(articlePath, {
				comments: authoredComments,
				hash,
			});
		}
		await this._saveCaches();
	}

	private async _saveCaches() {
		const data: CacheData = {};
		for (const [k, set] of this._commentsCache.entries()) {
			const comments = Array.from(set.comments || []);
			if (set.hash === null) continue;

			data[k] = {
				comments,
				hash: set.hash,
			};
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
				commentsCache.set(k, {
					comments,
					hash: data.hash,
				});
			}

			await this._validateCache(commentsCache);
		} catch (e) {
			console.error("Error loading catalog comments cache:", e);
		}
	}

	private async _validateCache(commentsCache: CatalogCache) {
		const entries = [...commentsCache];
		let needSave = false;

		await entries.forEachAsync(async ([articlePath, cache]) => {
			const path = new Path(articlePath);
			const currentHash = await this._hashCommentContentByPath(path);

			if (currentHash !== cache.hash && commentsCache.get(articlePath) === cache) {
				commentsCache.delete(articlePath);
				needSave = true;
			}
		});
		if (needSave && commentsCache === this._commentsCache) await this._saveCaches();
	}

	private async _hashCommentContentByPath(path: Path, commentContent?: string): Promise<number> {
		const article = this._catalog.findItemByItemPath<Article>(path);

		if (!article) return null;
		const articleContent = await articleContentIfPresent(article);
		if (articleContent === null) return null;
		if (!articleContent) return 0;
		const commentFileExist = await this._fp.exists(this._commentProvider.getFilePath(article.ref.path));

		if (!commentFileExist) return 0;
		const data = commentContent || (await this._fp.read(this._commentProvider.getFilePath(article.ref.path)));

		const hasher = XxHash.xxhash.create32(0);
		hasher.update(articleContent);
		hasher.update(data);
		return hasher.digest();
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
			await this._commentProvider.countCommentsRecursively(p.editTree, articlePath, pushArticleComment);
		});

		const comments = newCommentCache.size ? await this._commentProvider.getComments(articlePath) : {};
		await this.updateArticle(articlePath, comments, await article.getContent());
	}

	private _initArticleEvents(article: Article) {
		article.events.on("item-update-content", async (props) => {
			await this._loadCaches();
			const item = props.item as Article;

			this._clearCommentCounts(item.ref.path.value);
			if (await item.parsedContent.isNull()) return;

			await this._parseArticleForComments(item);
		});
	}

	private _initCatalogEvents() {
		this._fs.events.on("before-item-create", ({ catalog, mutableItem }) => {
			if (!catalog.basePath.compare(this._catalog.basePath)) return;
			this._initArticleEvents(mutableItem.item as Article);
		});

		this._catalog.events.on("item-deleted", async ({ ref }) => {
			await this._loadCaches();
			this._clearCommentCounts(ref.path.value);
			await this._saveCaches();
		});

		this._catalog.events.on("item-moved", ({ from, to }) => this._onItemPathChanged(from.path, to.path));
		this._catalog.events.on("item-props-updated", ({ ref, item }) =>
			this._onItemPathChanged(ref.path, item.ref.path),
		);

		this._catalog.events.on("checkout", () => this.invalidate());
		this._catalog.events.on("sync", () => this.invalidate());
	}
}

export default CommentsCountCache;
