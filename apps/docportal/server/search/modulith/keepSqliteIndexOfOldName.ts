import { closeSync, existsSync, openSync, readSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";

const OLD_NAME = "index.kv";
const SQLITE_HEADER = "SQLite format 3\0";

const isSqlite = (path: string): boolean => {
	const fd = openSync(path, "r");
	try {
		const header = Buffer.alloc(SQLITE_HEADER.length);
		readSync(fd, header, 0, header.length, 0);
		return header.toString("latin1") === SQLITE_HEADER;
	} finally {
		closeSync(fd);
	}
};

/**
 * The portal kept its SQLite index as `index.kv`, the name of the format before it. The file moves to the new name
 * with its journal, so the index is not built again; an `index.kv` in the old format stays where it is.
 */
export const keepSqliteIndexOfOldName = (indexFile: string): void => {
	const old = join(dirname(indexFile), OLD_NAME);
	if (existsSync(indexFile) || !existsSync(old) || !isSqlite(old)) return;
	for (const suffix of ["-wal", "-shm"]) if (existsSync(old + suffix)) renameSync(old + suffix, indexFile + suffix);
	renameSync(old, indexFile);
};
