import type { CatalogsDbRequest, CatalogsDbResult } from "@core/CatalogsDb/CatalogsDb";
import type { SqliteCatalogTrees } from "@ext/serach/modulith/sqlite/SqliteCatalogTrees";
import type { WasmSqliteDriver } from "./WasmSqliteDriver";

/** The web's journal of writes: what changed since the search index and the stored catalog trees were made. */
export class WebCatalogChangesStore {
	private readonly _markDirty;
	private readonly _forgetDirty;
	private readonly _searchState;
	private readonly _saveSearch;
	private readonly _revision;
	private readonly _pending;
	private readonly _addPending;
	private readonly _removePending;
	private readonly _retry;
	private readonly _saveRetry;

	constructor(
		private readonly _db: WasmSqliteDriver,
		private readonly _trees: SqliteCatalogTrees,
	) {
		_db.exec(`
			CREATE TABLE IF NOT EXISTS changed_paths (path TEXT PRIMARY KEY);
			CREATE TABLE IF NOT EXISTS search_state (
				id INTEGER PRIMARY KEY CHECK (id = 1), revision INTEGER NOT NULL, indexed_key TEXT, catalogs TEXT
			);
			INSERT OR IGNORE INTO search_state (id, revision) VALUES (1, 0);
			CREATE TABLE IF NOT EXISTS git_operations (op TEXT PRIMARY KEY, paths TEXT NOT NULL);
			CREATE TABLE IF NOT EXISTS search_retry (key TEXT PRIMARY KEY, catalogs TEXT NOT NULL);
		`);
		this._markDirty = _db.prepare("INSERT OR IGNORE INTO changed_paths VALUES (?)");
		this._forgetDirty = _db.prepare<[string, string]>(
			"DELETE FROM changed_paths WHERE path = ? OR instr(path, ? || '/') = 1",
		);
		this._searchState = _db.prepare<
			[],
			{ revision: number; indexed_key: string | null; catalogs: string | null; dirty: number }
		>("SELECT revision, indexed_key, catalogs, EXISTS (SELECT 1 FROM changed_paths) AS dirty FROM search_state");
		this._saveSearch = _db.prepare("UPDATE search_state SET indexed_key = ?, catalogs = ? WHERE revision = ?");
		this._revision = _db.prepare<[], { revision: number }>("SELECT revision FROM search_state");
		this._pending = _db.prepare<[], { op: string; paths: string }>("SELECT op, paths FROM git_operations");
		this._addPending = _db.prepare("INSERT OR REPLACE INTO git_operations VALUES (?, ?)");
		this._removePending = _db.prepare("DELETE FROM git_operations WHERE op = ?");
		this._retry = _db.prepare<[string], { catalogs: string }>("SELECT catalogs FROM search_retry WHERE key = ?");
		this._saveRetry = _db.prepare("INSERT OR REPLACE INTO search_retry VALUES (?, ?)");
	}

	handle(request: CatalogsDbRequest): CatalogsDbResult {
		switch (request.kind) {
			case "read-tree":
				return { treeJson: this._trees.read(request.key), revision: this._revision.get().revision };
			case "read-trees":
				return { trees: this._trees.readAll() };
			case "save-tree":
				// A git operation may still be writing there: the tree it would keep is half of the old and the new.
				if (this._pendingPaths().some((path) => overlaps(path, request.path))) return;
				this._trees.save(request);
				return;
			case "dirty":
				this._db.transaction(() => this._markPathsDirty(request.paths))();
				return true;
			case "git-start":
				this._db.transaction(() => {
					this._markPathsDirty(request.paths);
					this._addPending.run(request.op, JSON.stringify(request.paths));
				})();
				return true;
			case "git-end":
				this._db.transaction(() => {
					this._markPathsDirty(request.paths);
					this._removePending.run(request.op);
				})();
				return true;
			case "search-state": {
				const { revision, indexed_key, catalogs, dirty } = this._searchState.get();
				const coverage = indexed_key === request.key ? (JSON.parse(catalogs) as string[]) : [];
				const retry = this._retry.get(request.key);
				return {
					revision,
					indexed: indexed_key === request.key && request.catalogs.every((name) => coverage.includes(name)),
					confirmedForKey: indexed_key === request.key,
					dirty: Boolean(dirty),
					catalogs: coverage,
					retry: retry ? (JSON.parse(retry.catalogs) as string[]) : [],
				};
			}
			case "search-saved":
				this._db.transaction(() => {
					const running = this._settlePending(request.liveOps ?? []);
					// A catalog a running git operation writes into is half old, half new: it waits for the operation.
					const catalogs = request.catalogs.filter(
						(name) => !running.some((path) => overlaps(path, request.catalogPaths?.[name] ?? "/")),
					);
					const { changes } = this._saveSearch.run(request.key, JSON.stringify(catalogs), request.revision);
					if (!changes) return;
					this._saveRetry.run(request.key, JSON.stringify(request.retry ?? []));
					if (request.complete && catalogs.length === request.catalogs.length)
						this._db.exec("DELETE FROM changed_paths");
					// A catalog whose pass keeps failing must not keep the writes into the others dirty for good.
					else
						for (const name of catalogs) {
							const path = request.catalogPaths?.[name];
							if (path) this._forgetDirty.run(path, path);
						}
				})();
				return;
		}
	}

	private _markPathsDirty(paths: string[]): void {
		this._db.exec("UPDATE search_state SET revision = revision + 1, indexed_key = NULL");
		for (const path of paths) {
			this._markDirty.run(path);
			this._trees.forget(path);
		}
	}

	/** Marks the operations of closed tabs dirty again; answers the paths the running ones write into. */
	private _settlePending(liveOps: string[]): string[] {
		const running: string[] = [];
		for (const { op, paths } of this._pending.all()) {
			if (liveOps.includes(op)) running.push(...(JSON.parse(paths) as string[]));
			else {
				this._markPathsDirty(JSON.parse(paths) as string[]);
				this._removePending.run(op);
			}
		}
		return running;
	}

	private _pendingPaths(): string[] {
		return this._pending.all().flatMap(({ paths }) => JSON.parse(paths) as string[]);
	}

	invalidateSearch(): void {
		this._db.exec("UPDATE search_state SET indexed_key = NULL WHERE indexed_key IS NOT NULL");
	}
}

const overlaps = (a: string, b: string): boolean =>
	a === "/" || b === "/" || a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
