import type { ParentLinkArticle } from "@ics/article-search/article";
import type {
	ArticleStorage,
	ArticleStorageProvider,
	StorageArticlePayload,
} from "@ics/article-search/article/storage";
import { FsCommitableSimpleArticleStorage } from "@ics/article-search/article/storage/fs";
import type { IndexWriter } from "@ics/article-search/data/index";
import { MemoryFsProvider } from "@ics/article-search/fs";
import type { SqliteArticleIndexOptions } from "@ics/article-search-sqlite";

export type SearchSqliteDriver = NonNullable<SqliteArticleIndexOptions["driver"]>;

export const INDEXED_ARTICLE_FIELDS = ["wsPath", "catalogId", "lang", "type", "refPath", "articleId"];

const link = (id: string): ParentLinkArticle => ({ id, title: "", metadata: {}, children: [] });

/** SQLite persists one row per article. The existing metadata index handles filters and hierarchy in memory. */
export class SqliteArticlePayloads implements ArticleStorageProvider {
	private _storage: Promise<ArticleStorage> | undefined;
	private readonly _pending = new Map<string, StorageArticlePayload>();
	private readonly _select;
	private readonly _put;
	private readonly _remove;
	private readonly _initialized;

	constructor(private readonly _db: SearchSqliteDriver) {
		_db.exec(`
			CREATE TABLE IF NOT EXISTS search_payloads (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
			CREATE TABLE IF NOT EXISTS search_payloads_ready (id INTEGER PRIMARY KEY CHECK (id = 1));
		`);
		this._select = _db.prepare<[], { payload: string }>("SELECT payload FROM search_payloads ORDER BY rowid");
		this._put = _db.prepare<[string, string]>(`
			INSERT INTO search_payloads VALUES (?, ?)
			ON CONFLICT (id) DO UPDATE SET payload = excluded.payload
			WHERE search_payloads.payload <> excluded.payload
		`);
		this._remove = _db.prepare<[string]>("DELETE FROM search_payloads WHERE id = ?");
		this._initialized = _db.prepare("SELECT 1 FROM search_payloads_ready");
	}

	get initialized(): boolean {
		return this._initialized.get() !== undefined;
	}

	initialize(payloads: StorageArticlePayload[]): void {
		this._db.transaction(() => {
			for (const payload of payloads) this._put.run(payload.id, JSON.stringify(payload));
			this._db.exec("INSERT INTO search_payloads_ready VALUES (1)");
		})();
	}

	async create(): Promise<ArticleStorage> {
		return this.get();
	}

	async get(): Promise<ArticleStorage> {
		this._storage ??= this._load();
		return this._storage;
	}

	async tryGet(): Promise<ArticleStorage | undefined> {
		return this.initialized ? this.get() : undefined;
	}

	writer(index: IndexWriter): IndexWriter {
		return {
			putArticle: (article) => {
				const payload = this._pending.get(article.id);
				if (!payload) throw new Error(`Missing metadata for ${article.id}`);
				this._begin();
				this._put.run(article.id, JSON.stringify(payload));
				index.putArticle(article);
				this._pending.delete(article.id);
			},
			deleteArticle: (id) => {
				this._begin();
				this._remove.run(id);
				index.deleteArticle(id);
			},
		};
	}

	rollback(): void {
		if (this._db.inTransaction) this._db.exec("ROLLBACK");
		this._pending.clear();
		this._storage = undefined;
	}

	private _begin(): void {
		if (!this._db.inTransaction) this._db.exec("BEGIN");
	}

	private async _load(): Promise<ArticleStorage> {
		const memory = await FsCommitableSimpleArticleStorage.create({
			fsProvider: new MemoryFsProvider(),
			indexedMetadataFields: INDEXED_ARTICLE_FIELDS,
		});
		await memory.save(
			this._select.all().map(({ payload }) => {
				const data: StorageArticlePayload = JSON.parse(payload);
				return {
					id: data.id,
					title: data.title,
					metadata: data.metadata,
					parent: data.parentId === undefined ? undefined : link(data.parentId),
					children: data.childrenIds.map(link),
				};
			}),
		);
		return {
			getInfo: () => memory.getInfo(),
			getPayload: (ids) => memory.getPayload(ids),
			getPayloads: (filters) => memory.getPayloads(filters),
			save: async (articles) => {
				for (const article of articles) {
					this._pending.set(article.id, {
						id: article.id,
						title: article.title,
						metadata: article.metadata,
						parentId: article.parent?.id,
						childrenIds: article.children.map(({ id }) => id),
					});
				}
				await memory.save(articles);
			},
			remove: (ids) => memory.remove(ids),
		};
	}
}
