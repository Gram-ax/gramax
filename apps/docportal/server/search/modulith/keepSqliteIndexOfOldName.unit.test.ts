/**
 * @jest-environment node
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { keepSqliteIndexOfOldName } from "./keepSqliteIndexOfOldName";

let dir: string;
const at = (name: string) => join(dir, name);

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "search-index-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("A portal's search index under the old name", () => {
	test("moves to the new name with its journal when it is SQLite", () => {
		writeFileSync(at("index.kv"), "SQLite format 3\0pages");
		writeFileSync(at("index.kv-wal"), "wal");

		keepSqliteIndexOfOldName(at("search.sqlite"));

		expect(readFileSync(at("search.sqlite"), "latin1")).toBe("SQLite format 3\0pages");
		expect(readFileSync(at("search.sqlite-wal"), "latin1")).toBe("wal");
		expect(existsSync(at("index.kv"))).toBe(false);
	});

	test("stays where it is when it is in the format before SQLite", () => {
		writeFileSync(at("index.kv"), "msgpack");

		keepSqliteIndexOfOldName(at("search.sqlite"));

		expect(existsSync(at("index.kv"))).toBe(true);
		expect(existsSync(at("search.sqlite"))).toBe(false);
	});

	test("does not replace an index already under the new name", () => {
		writeFileSync(at("index.kv"), "SQLite format 3\0old");
		writeFileSync(at("search.sqlite"), "SQLite format 3\0new");

		keepSqliteIndexOfOldName(at("search.sqlite"));

		expect(readFileSync(at("search.sqlite"), "latin1")).toBe("SQLite format 3\0new");
	});
});
