import { Database } from "bun:sqlite";
import { rmSync } from "node:fs";
import Path from "@core/FileProvider/Path/Path";
import { type HandlerContext, handleMessage } from "@ext/serach/modulith/search/worker/modulithSearch.base.worker";
import type { SearchWorkerInMessage } from "@ext/serach/modulith/search/worker/types";
import { SqliteArticlePayloads } from "@ext/serach/modulith/sqlite/SqliteArticlePayloads";
import { SqliteCatalogTrees } from "@ext/serach/modulith/sqlite/SqliteCatalogTrees";
import { SqliteParseCache } from "@ext/serach/modulith/sqlite/SqliteParseCache";
import type { SqliteArticleIndexArticleId, SqliteArticleIndexChunkId } from "@ics/article-search-sqlite";
import { BunSqliteDriver, openSqliteIndex } from "@ics/article-search-sqlite/bun";
import { keepSqliteIndexOfOldName } from "./keepSqliteIndexOfOldName";

/** Only caches live there: a file that is broken or of an old schema is made anew. */
const openCatalogs = (file: string) => {
	const open = () => {
		const db = new Database(file, { create: true });
		try {
			const driver = new BunSqliteDriver(db);
			return { db, cache: new SqliteParseCache(driver), trees: new SqliteCatalogTrees(driver) };
		} catch (error) {
			db.close();
			throw error;
		}
	};
	try {
		return open();
	} catch {
		for (const part of ["", "-wal", "-shm"]) rmSync(`${file}${part}`, { force: true });
		return open();
	}
};

const handlerContext: HandlerContext<SqliteArticleIndexChunkId, SqliteArticleIndexArticleId> = {
	postMessage: (data) => postMessage(data),
	getIndexFactory: ({ indexFile }) => {
		return async (tokenizer) => {
			keepSqliteIndexOfOldName(indexFile.toString());
			const driver = new BunSqliteDriver(new Database(indexFile.toString(), { create: true }));
			const index = openSqliteIndex(indexFile.toString(), tokenizer, {
				driver,
				cacheSizeKib: -262144, // 256MB (in KB)
				walSizeLimitBytes: 268435456, // 256MB
			});
			let catalogs: ReturnType<typeof openCatalogs>;
			try {
				catalogs = openCatalogs(indexFile.parentDirectoryPath.join(new Path("catalogs.sqlite")).value);
			} catch (error) {
				index.close();
				throw error;
			}
			const { db: catalogsDb, cache, trees } = catalogs;
			const hasRoot = driver.prepare("SELECT 1 FROM articles LIMIT 1");
			return {
				payloads: new SqliteArticlePayloads(driver),
				catalogsDb: async (request) => {
					if ("cacheKey" in request) return cache.handle(request);
					if (request.kind === "read-tree") return { treeJson: trees.read(request.key) };
					if (request.kind === "read-trees") return { trees: trees.readAll() };
					if (request.kind === "save-tree") trees.save(request);
				},
				isEmpty: () => hasRoot.get() === undefined,
				reader: index,
				writer: index,
				commit: () => index.commit(),
				close: async () => {
					await index.commit();
					index.close();
					catalogsDb.close();
				},
			};
		};
	},
};

self.onmessage = (event: MessageEvent<SearchWorkerInMessage>) => {
	void handleMessage(event.data, handlerContext);
};
