import type { CatalogsDbRequest, CatalogsDbResult } from "@core/CatalogsDb/CatalogsDb";
import type { SearchSqliteDriver } from "./SqliteArticlePayloads";

export class SqliteParseCache {
	private readonly _read;
	private readonly _write;
	private readonly _delete;
	private readonly _deleteSubtree;

	constructor(driver: SearchSqliteDriver) {
		driver.exec("CREATE TABLE IF NOT EXISTS parse_cache (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
		this._read = driver.prepare<[string], { value: string }>("SELECT value FROM parse_cache WHERE key = ?");
		this._write = driver.prepare<[string, string]>("INSERT OR REPLACE INTO parse_cache VALUES (?, ?)");
		this._delete = driver.prepare<[string]>("DELETE FROM parse_cache WHERE key = ?");
		this._deleteSubtree = driver.prepare<[string]>("DELETE FROM parse_cache WHERE instr(key, ? || '/') = 1");
	}

	handle(request: Extract<CatalogsDbRequest, { cacheKey: string }>): CatalogsDbResult {
		switch (request.kind) {
			case "read-cache":
				return { cacheValue: this._read.get(request.cacheKey)?.value ?? null };
			case "save-cache":
				this._write.run(request.cacheKey, request.cacheValue);
				return true;
			case "delete-cache":
				this._delete.run(request.cacheKey);
				if (request.subtree) this._deleteSubtree.run(request.cacheKey);
				return true;
		}
	}
}
