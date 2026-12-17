/**
 * @jest-environment node
 */
import { createSearchTokenizer } from "@ext/serach/modulith/createSearchTokenizer";

/** Files whose content no statement of the current schema accepts, until they are mockUnlinked. */
const mockOldSchema = new Map<string, string>();
const mockOpen = new Set<string>();
const mockUnlinked: { file: string; whileOpen: boolean }[] = [];

jest.mock("@sqlite.org/sqlite-wasm", () => {
	const actual = jest.requireActual("@sqlite.org/sqlite-wasm");
	return {
		// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
		__esModule: true,
		default: async () => {
			const sqlite3 = await actual.default();
			// OPFS is not there: each file of the pool is a database in memory that keeps its content until mockUnlinked.
			function OpfsSAHPoolDb(file: string) {
				const db = new sqlite3.oo1.DB(":memory:");
				if (mockOldSchema.has(file)) db.exec(mockOldSchema.get(file));
				mockOpen.add(file);
				const close = db.close.bind(db);
				db.close = () => {
					mockOpen.delete(file);
					return close();
				};
				return db;
			}
			const pool = {
				OpfsSAHPoolDb,
				reserveMinimumCapacity: async () => {},
				unlink: (file: string) => {
					mockUnlinked.push({ file, whileOpen: mockOpen.has(file) });
					mockOldSchema.delete(file);
				},
			};
			return { ...sqlite3, installOpfsSAHPoolVfs: async () => pool };
		},
	};
});

beforeAll(() => {
	Object.defineProperty(globalThis, "navigator", {
		value: { storage: { getDirectory: () => {} } },
		configurable: true,
	});
	Object.assign(globalThis, {
		FileSystemFileHandle: class {
			createSyncAccessHandle() {}
		},
	});
});

beforeEach(() => {
	mockOldSchema.clear();
	mockOpen.clear();
	mockUnlinked.length = 0;
});

const openIndex = async () => {
	const { openSqliteSearchIndex } = await import("./openSqliteSearchIndex");
	return openSqliteSearchIndex(createSearchTokenizer());
};

describe("The web's search files", () => {
	test("a catalogs database of an old schema is made anew, and the search index stays", async () => {
		mockOldSchema.set("/catalogs.sqlite", "CREATE TABLE catalog_trees (key TEXT PRIMARY KEY)");

		const index = await openIndex();

		expect(mockUnlinked).toEqual([{ file: "/catalogs.sqlite", whileOpen: false }]);
		await expect(index.catalogsDb({ kind: "read-tree", key: "a" })).resolves.toEqual({
			treeJson: null,
			revision: 0,
		});
		await index.close();
	});

	test("a broken search index is made anew with no connection left open to it", async () => {
		mockOldSchema.set("/search.sqlite", "CREATE TABLE articles (id INTEGER PRIMARY KEY)");

		const index = await openIndex();

		expect(mockUnlinked).toEqual([{ file: "/search.sqlite", whileOpen: false }]);
		expect(index.isEmpty()).toBe(true);
		await index.close();
		expect(mockOpen.size).toBe(0);
	});
});
