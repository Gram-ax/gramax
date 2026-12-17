/**
 * @jest-environment node
 */
import type { CatalogTreeDto } from "@core/FileStructue/backend/FileStructureBackend";
import { SqliteCatalogTrees } from "@ext/serach/modulith/sqlite/SqliteCatalogTrees";
import { WasmSqliteDriver } from "./WasmSqliteDriver";
import { WebCatalogChangesStore } from "./WebCatalogChangesStore";

const treeOf = (store: WebCatalogChangesStore, key: string) => {
	const { treeJson } = store.handle({ kind: "read-tree", key }) as { treeJson: string | null };
	return treeJson && JSON.parse(treeJson);
};

const tree: CatalogTreeDto = { docrootRel: ".doc-root.yaml", catalogProps: { title: "Test" }, children: [] };
const treeJson = JSON.stringify(tree);
const storeOn = (driver: WasmSqliteDriver) => new WebCatalogChangesStore(driver, new SqliteCatalogTrees(driver));

test("keeps the dirty mark after a failed checkpoint and invalidates only overlapping scans", async () => {
	const { default: init } = await import("@sqlite.org/sqlite-wasm");
	const sqlite = await init();
	const driver = new WasmSqliteDriver(new sqlite.oo1.DB(":memory:"), sqlite.capi);
	const store = storeOn(driver);

	try {
		store.handle({ kind: "save-tree", key: "a", alias: "a-docroot", path: "/mnt/docs/a", treeJson });
		store.handle({ kind: "save-tree", key: "ab", path: "/mnt/docs/ab", treeJson });
		store.handle({ kind: "search-saved", key: "workspace", catalogs: ["a"], complete: true, revision: 0 });
		expect(store.handle({ kind: "search-state", key: "workspace", catalogs: ["a"] })).toEqual({
			indexed: true,
			confirmedForKey: true,
			catalogs: ["a"],
			revision: 0,
			dirty: false,
			retry: [],
		});

		expect(store.handle({ kind: "dirty", paths: ["/mnt/docs/a/article.md"] })).toBe(true);
		store.handle({ kind: "search-saved", key: "workspace", catalogs: ["a"], complete: true, revision: 0 });
		expect(treeOf(store, "a")).toBeNull();
		expect(treeOf(store, "a-docroot")).toBeNull();
		expect(treeOf(store, "ab")).toEqual(tree);
		expect(store.handle({ kind: "search-state", key: "workspace", catalogs: ["a"] })).toEqual({
			indexed: false,
			confirmedForKey: false,
			catalogs: [],
			revision: 1,
			dirty: true,
			retry: [],
		});

		store.handle({ kind: "search-saved", key: "workspace", catalogs: ["a"], complete: true, revision: 1 });
		expect(store.handle({ kind: "search-state", key: "workspace", catalogs: ["a"] })).toEqual({
			indexed: true,
			confirmedForKey: true,
			catalogs: ["a"],
			revision: 1,
			dirty: false,
			retry: [],
		});
		store.handle({ kind: "dirty", paths: ["/"] });
		expect(treeOf(store, "ab")).toBeNull();
	} finally {
		driver.close();
	}
});

test("keeps one tree of a catalog: a tree saved under other options is dropped", async () => {
	const { default: init } = await import("@sqlite.org/sqlite-wasm");
	const sqlite = await init();
	const driver = new WasmSqliteDriver(new sqlite.oo1.DB(":memory:"), sqlite.capi);
	const store = storeOn(driver);
	try {
		store.handle({ kind: "save-tree", key: "a-old-opts", path: "/mnt/docs/a", treeJson });
		store.handle({ kind: "save-tree", key: "a", alias: "a-docroot", path: "/mnt/docs/a", treeJson });
		store.handle({ kind: "save-tree", key: "b", path: "/mnt/docs/b", treeJson });

		expect(Object.keys((store.handle({ kind: "read-trees" }) as { trees: object }).trees).sort()).toEqual([
			"a",
			"a-docroot",
			"b",
		]);
	} finally {
		driver.close();
	}
});

test("forgets the writes into a confirmed catalog though another one keeps failing", async () => {
	const { default: init } = await import("@sqlite.org/sqlite-wasm");
	const sqlite = await init();
	const driver = new WasmSqliteDriver(new sqlite.oo1.DB(":memory:"), sqlite.capi);
	const store = storeOn(driver);
	const dirty = () =>
		(store.handle({ kind: "search-state", key: "workspace", catalogs: ["a", "b"] }) as { dirty: boolean }).dirty;
	const saved = (catalogs: string[]) =>
		store.handle({
			kind: "search-saved",
			key: "workspace",
			catalogs,
			complete: false,
			revision: 1,
			catalogPaths: { a: "/mnt/docs/a", b: "/mnt/docs/b" },
		});
	try {
		store.handle({ kind: "dirty", paths: ["/mnt/docs/a/article.md"] });
		saved(["b"]);
		expect(dirty()).toBe(true);

		saved(["a"]);
		expect(dirty()).toBe(false);
	} finally {
		driver.close();
	}
});

describe("A git operation recorded as pending", () => {
	const openStore = async () => {
		const { default: init } = await import("@sqlite.org/sqlite-wasm");
		const sqlite = await init();
		const driver = new WasmSqliteDriver(new sqlite.oo1.DB(":memory:"), sqlite.capi);
		return { driver, store: storeOn(driver) };
	};
	const state = (store: WebCatalogChangesStore) =>
		store.handle({ kind: "search-state", key: "workspace", catalogs: ["a"] }) as {
			indexed: boolean;
			dirty: boolean;
			revision: number;
		};
	const saved = (store: WebCatalogChangesStore, liveOps: string[]) =>
		store.handle({
			kind: "search-saved",
			key: "workspace",
			catalogs: ["a"],
			complete: true,
			revision: state(store).revision,
			liveOps,
		});

	test("lets no pass be confirmed and no tree it touches be kept while its tab runs it", async () => {
		const { driver, store } = await openStore();
		try {
			store.handle({ kind: "git-start", op: "checkout", paths: ["/mnt/docs/a"] });

			store.handle({ kind: "save-tree", key: "a", path: "/mnt/docs/a", treeJson });
			store.handle({ kind: "save-tree", key: "b", path: "/mnt/docs/b", treeJson });
			saved(store, ["checkout"]);

			expect(treeOf(store, "a")).toBeNull();
			expect(treeOf(store, "b")).toEqual(tree);
			expect(state(store)).toMatchObject({ indexed: false, dirty: true });

			store.handle({ kind: "git-end", op: "checkout", paths: ["/mnt/docs/a"] });
			saved(store, []);
			expect(state(store)).toMatchObject({ indexed: true, dirty: false });
		} finally {
			driver.close();
		}
	});

	test("is marked dirty again once its tab is gone, so the pass that saw half of it is not confirmed", async () => {
		const { driver, store } = await openStore();
		try {
			store.handle({ kind: "git-start", op: "clone", paths: ["/mnt/docs/a"] });
			const before = state(store).revision;

			saved(store, []);

			expect(state(store)).toMatchObject({ indexed: false, dirty: true });
			expect(state(store).revision).toBeGreaterThan(before);
			saved(store, []);
			expect(state(store)).toMatchObject({ indexed: true, dirty: false });
		} finally {
			driver.close();
		}
	});
	test("confirms the catalogs it does not write into, and keeps the queue of writes until it ends", async () => {
		const { driver, store } = await openStore();
		try {
			store.handle({ kind: "git-start", op: "clone", paths: ["/mnt/docs/big"] });
			const { revision } = state(store);

			store.handle({
				kind: "search-saved",
				key: "workspace",
				catalogs: ["a", "big"],
				complete: true,
				revision,
				liveOps: ["clone"],
				catalogPaths: { a: "/mnt/docs/a", big: "/mnt/docs/big" },
				retry: ["a"],
			});

			expect(store.handle({ kind: "search-state", key: "workspace", catalogs: ["a", "big"] })).toEqual({
				revision,
				indexed: false,
				confirmedForKey: true,
				dirty: true,
				catalogs: ["a"],
				retry: ["a"],
			});
		} finally {
			driver.close();
		}
	});
});
