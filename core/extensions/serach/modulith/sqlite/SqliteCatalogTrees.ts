import type { CatalogsDbRequest } from "@core/CatalogsDb/CatalogsDb";
import type { SearchSqliteDriver } from "./SqliteArticlePayloads";

type SaveTree = Extract<CatalogsDbRequest, { kind: "save-tree" }>;

/** The stored catalog trees of `catalogs.sqlite`: see `CatalogTreeSnapshot`. */
export class SqliteCatalogTrees {
	private readonly _read;
	private readonly _readAll;
	private readonly _save;
	private readonly _dropOthers;
	private readonly _forget;

	constructor(driver: SearchSqliteDriver) {
		driver.exec(
			"CREATE TABLE IF NOT EXISTS catalog_trees (key TEXT PRIMARY KEY, path TEXT NOT NULL, tree TEXT NOT NULL)",
		);
		this._read = driver.prepare<[string], { tree: string }>("SELECT tree FROM catalog_trees WHERE key = ?");
		this._readAll = driver.prepare<[], { key: string; tree: string }>("SELECT key, tree FROM catalog_trees");
		this._save = driver.prepare<[string, string, string]>("INSERT OR REPLACE INTO catalog_trees VALUES (?, ?, ?)");
		this._dropOthers = driver.prepare<[string, string, string]>(
			"DELETE FROM catalog_trees WHERE path = ? AND key NOT IN (?, ?)",
		);
		this._forget = driver.prepare<[string, string, string, string]>(`
			DELETE FROM catalog_trees WHERE ? = '/' OR path = ? OR instr(path, ? || '/') = 1 OR instr(?, path || '/') = 1
		`);
	}

	read(key: string): string | null {
		return this._read.get(key)?.tree ?? null;
	}

	readAll(): Record<string, string> {
		return Object.fromEntries(this._readAll.all().map(({ key, tree }) => [key, tree]));
	}

	/** A tree of the same catalog kept under other scan options or an older format is never read again. */
	save({ key, alias, path, treeJson }: SaveTree): void {
		this._dropOthers.run(path, key, alias ?? key);
		this._save.run(key, path, treeJson);
		if (alias) this._save.run(alias, path, treeJson);
	}

	/** Every tree that holds the path or lies under it. */
	forget(path: string): void {
		this._forget.run(path, path, path, path);
	}
}
