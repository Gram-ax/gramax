import type { SqliteArticleIndexOptions } from "@ics/article-search-sqlite";
import type { BindingSpec, Database, PreparedStatement, Sqlite3Static } from "@sqlite.org/sqlite-wasm";
import { Buffer } from "buffer";

type SqliteDriver = NonNullable<SqliteArticleIndexOptions["driver"]>;

// The chunk comparison in `SqliteArticleIndex` calls `equals`, which only a Buffer has and takes only a Buffer
const toBuffers = (row: Record<string, unknown>) => {
	for (const key in row) {
		const value = row[key];
		if (value instanceof Uint8Array) row[key] = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
	}
	return row;
};

class WasmStmt<TParams extends unknown[], TRow> {
	constructor(
		private readonly _stmt: PreparedStatement,
		private readonly _db: Database,
		private readonly _capi: Sqlite3Static["capi"],
	) {}

	all(...params: TParams): TRow[] {
		return this._use(params, () => {
			const rows: TRow[] = [];
			while (this._stmt.step()) rows.push(toBuffers(this._stmt.get({})) as TRow);
			return rows;
		});
	}

	get(...params: TParams): TRow | undefined {
		return this._use(params, () => (this._stmt.step() ? (toBuffers(this._stmt.get({})) as TRow) : undefined));
	}

	run(...params: TParams) {
		return this._use(params, () => {
			this._stmt.step();
			return {
				lastInsertRowid: this._capi.sqlite3_last_insert_rowid(this._db),
				changes: this._capi.sqlite3_changes(this._db),
			};
		});
	}

	private _use<T>(params: TParams, read: () => T): T {
		if (params.length > 0) this._stmt.bind(params as BindingSpec);
		try {
			return read();
		} finally {
			this._stmt.reset(true);
		}
	}
}

/** `SqliteArticleIndex` over SQLite in WASM: the calls are synchronous, as the index needs and `invoke` is not. */
export class WasmSqliteDriver implements SqliteDriver {
	constructor(
		private readonly _db: Database,
		private readonly _capi: Sqlite3Static["capi"],
	) {}

	get inTransaction(): boolean {
		return this._capi.sqlite3_get_autocommit(this._db) === 0;
	}

	prepare<TParams extends unknown[] = unknown[], TRow = unknown>(sql: string): WasmStmt<TParams, TRow> {
		return new WasmStmt<TParams, TRow>(this._db.prepare(sql), this._db, this._capi);
	}

	exec(sql: string): void {
		this._db.exec(sql);
	}

	pragma(sql: string): void {
		// WAL needs shared memory, which a VFS over OPFS does not have; a single connection loses nothing without it
		this._db.exec(`PRAGMA ${sql.replace(/^journal_mode\s*=\s*WAL$/i, "journal_mode = TRUNCATE")}`);
	}

	close(): void {
		this._db.close();
	}

	transaction(fn: () => void): () => void {
		return () => {
			this._db.exec("BEGIN");
			try {
				fn();
				this._db.exec("COMMIT");
			} catch (error) {
				this._db.exec("ROLLBACK");
				throw error;
			}
		};
	}
}
