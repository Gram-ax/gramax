import { addEvent, Level } from "@ext/loggers/opentelemetry";
import type { IndexFactoryResult } from "@ext/serach/modulith/createSearchService";
import { SqliteArticlePayloads } from "@ext/serach/modulith/sqlite/SqliteArticlePayloads";
import { SqliteCatalogTrees } from "@ext/serach/modulith/sqlite/SqliteCatalogTrees";
import { SqliteParseCache } from "@ext/serach/modulith/sqlite/SqliteParseCache";
import type { SearchTokenizer } from "@ics/article-search/search";
import {
	createSqliteIndex,
	type SqliteArticleIndexArticleId,
	type SqliteArticleIndexChunkId,
} from "@ics/article-search-sqlite";
import sqlite3InitModule, { type SAHPoolUtil, type Sqlite3Static } from "@sqlite.org/sqlite-wasm";
import { BoundedTransactionWriter } from "./BoundedTransactionWriter";
import { WasmSqliteDriver } from "./WasmSqliteDriver";
import { WebCatalogChangesStore } from "./WebCatalogChangesStore";

const POOL_NAME = "gramax-search";
const INDEX_FILE = "/search.sqlite";
// The catalog trees, the journal of writes and the parse caches: a write is marked without waiting for an index pass
const CATALOGS_FILE = "/catalogs.sqlite";
// Each database with its journal, and a spare: the pool reserves a file in OPFS for each
const POOL_FILES = 6;
const CACHE_SIZE_KIB = -32768;

export type SqliteSearchIndex = IndexFactoryResult<SqliteArticleIndexChunkId, SqliteArticleIndexArticleId>;

const hasOpfsSyncAccess = (): boolean =>
	typeof navigator.storage?.getDirectory === "function" &&
	typeof FileSystemFileHandle !== "undefined" &&
	"createSyncAccessHandle" in FileSystemFileHandle.prototype;

let opened: Promise<{ sqlite3: Sqlite3Static; pool: SAHPoolUtil }> | undefined;

const openPool = () => {
	opened ??= (async () => {
		const sqlite3 = await sqlite3InitModule();
		const pool = await sqlite3.installOpfsSAHPoolVfs({ name: POOL_NAME, initialCapacity: POOL_FILES });
		await pool.reserveMinimumCapacity(POOL_FILES);
		return { sqlite3, pool };
	})();
	return opened;
};

type OpenDb = InstanceType<SAHPoolUtil["OpfsSAHPoolDb"]>;

/** A broken file or one of an old schema fails only on its first statement: in the stores, not when it opens. */
const openWith = <T>(pool: SAHPoolUtil, file: string, stores: (db: OpenDb) => T): T & { db: OpenDb } => {
	const db = new pool.OpfsSAHPoolDb(file);
	try {
		return { ...stores(db), db };
	} catch (error) {
		db.close();
		throw error;
	}
};

const openAnewIfBroken = <T>(pool: SAHPoolUtil, file: string, event: string, open: () => T): T => {
	try {
		return open();
	} catch (corrupted) {
		addEvent(event, Level.Important, { error: String(corrupted) });
		pool.unlink(file);
		return open();
	}
};

const openCatalogs = (sqlite3: Sqlite3Static, pool: SAHPoolUtil) =>
	openAnewIfBroken(pool, CATALOGS_FILE, "search-catalogs-sqlite-reset", () =>
		openWith(pool, CATALOGS_FILE, (db) => {
			const driver = new WasmSqliteDriver(db, sqlite3.capi);
			return {
				changes: new WebCatalogChangesStore(driver, new SqliteCatalogTrees(driver)),
				cache: new SqliteParseCache(driver),
			};
		}),
	);

const openIndex = (sqlite3: Sqlite3Static, pool: SAHPoolUtil, tokenizer: SearchTokenizer) =>
	openAnewIfBroken(pool, INDEX_FILE, "search-index-sqlite-reset", () =>
		openWith(pool, INDEX_FILE, (db) => {
			const driver = new WasmSqliteDriver(db, sqlite3.capi);
			return {
				index: createSqliteIndex(driver, tokenizer, { cacheSizeKib: CACHE_SIZE_KIB }),
				payloads: new SqliteArticlePayloads(driver),
				isEmpty: driver.prepare("SELECT 1 FROM articles LIMIT 1"),
			};
		}),
	);

const searchIndexOf = (
	pool: SAHPoolUtil,
	{ index, payloads, isEmpty }: ReturnType<typeof openIndex>,
	{ changes, cache, db: catalogsDb }: ReturnType<typeof openCatalogs>,
): SqliteSearchIndex => ({
	reader: index,
	payloads,
	writer: new BoundedTransactionWriter(index),
	commit: () => index.commit(),
	catalogsDb: async (request) => ("cacheKey" in request ? cache.handle(request) : changes.handle(request)),
	invalidateSearchState: () => changes.invalidateSearch(),
	close: async () => {
		await index.commit();
		index.close();
		catalogsDb.close();
	},
	// The catalogs database stays: it answers for the files, not for the index.
	destroy: async () => {
		index.close();
		catalogsDb.close();
		pool.unlink(INDEX_FILE);
	},
	isEmpty: () => isEmpty.get() === undefined,
});

/** The web keeps its files in OPFS: where the browser gives no sync access to it, the app does not start at all. */
export const openSqliteSearchIndex = async (tokenizer: SearchTokenizer): Promise<SqliteSearchIndex> => {
	if (!hasOpfsSyncAccess()) throw new Error("no OPFS sync access for the search index");

	const { sqlite3, pool } = await openPool().catch((error) => {
		opened = undefined;
		throw error;
	});
	const catalogs = openCatalogs(sqlite3, pool);
	try {
		return searchIndexOf(pool, openIndex(sqlite3, pool, tokenizer), catalogs);
	} catch (error) {
		catalogs.db.close();
		throw error;
	}
};
