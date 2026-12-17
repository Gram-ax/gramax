// biome-ignore-all lint/style/useNamingConvention: the test stubs private ModulithService members
import Path from "@core/FileProvider/Path/Path";
import { BuiltCatalogs, type BuiltCatalogsStorage } from "./BuiltCatalogs";
import { SearchCaches } from "./cache/SearchCaches";
import { ModulithService } from "./ModulithService";

const memoryStorage = () => {
	const files = new Map<string, string>();
	const storage: BuiltCatalogsStorage = {
		exists: async (path: Path) => files.has(path.value),
		read: async (path: Path) => files.get(path.value) ?? "",
		write: async (path: Path, data: string | Buffer) => {
			files.set(path.value, String(data));
		},
	};
	return { storage, files };
};

const gate = () => {
	let open: () => void;
	const opened = new Promise<void>((resolve) => {
		open = resolve;
	});
	return { opened, open: () => open() };
};

const makeService = (storage: BuiltCatalogsStorage, { immediateIndexing = false } = {}) => {
	const catalogs = new Map([["docs", { name: "docs", basePath: new Path("docs"), props: {}, behavior: {} }]]);
	const workspace = {
		path: () => "/ws",
		getAllCatalogs: () => catalogs,
		getContextlessCatalog: async (name: string) => catalogs.get(name),
		getFileProvider: () => ({}),
	};
	const commit = jest.fn(async () => {});
	const service = new ModulithService({
		wm: { current: () => workspace },
		localClient: { commit },
		builtCatalogs: new BuiltCatalogs(storage),
		caches: new SearchCaches(undefined),
		immediateIndexing,
	} as never);
	const internals = service as never as Record<string, (...args: unknown[]) => unknown>;
	jest.spyOn(internals, "_beginUpdate").mockImplementation(() => undefined);
	jest.spyOn(internals, "_endUpdate").mockImplementation(() => undefined);
	jest.spyOn(internals, "_updateBothClients").mockImplementation(async () => undefined);

	let pass: ReturnType<typeof gate> | undefined;
	const actualize = jest.spyOn(internals, "_actualizeCatalogImpl").mockImplementation(async () => {
		await pass?.opened;
	});

	/** Starts a pass over `docs` that stays open until `finish` is called. */
	const startHeldPass = () => {
		pass = gate();
		const running = service.updateIndex({ force: true, catalogName: "docs" });
		return {
			finish: async () => {
				pass.open();
				await running;
				pass = undefined;
			},
		};
	};

	const commitIndex = () => internals._flushCommitClient() as Promise<void>;
	const firstProgressItem = async () => {
		const items = service.progress({});
		const first = await items.next();
		await items.return(undefined);
		return first.value;
	};

	/** Holds a change of `docs` the way the portal handles it: a pass with no index update request. */
	const startHeldChange = () => {
		pass = gate();
		const running = internals._onCatalogChange(catalogs.get("docs")) as Promise<void>;
		return {
			finish: async () => {
				pass.open();
				await running;
				pass = undefined;
			},
		};
	};

	return { service, catalogs, commit, actualize, startHeldPass, startHeldChange, commitIndex, firstProgressItem };
};

describe("Indexing banner", () => {
	test("shows no progress while a built catalog is refreshed", async () => {
		const { storage } = memoryStorage();
		const first = makeService(storage);
		await first.service.updateIndex({ force: true, catalogName: "docs" });
		await first.commitIndex();

		const restarted = makeService(storage);
		const pass = restarted.startHeldPass();
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(await restarted.firstProgressItem()).toEqual({ type: "done" });
		await pass.finish();
	});

	test("shows progress while a catalog is built for the first time", async () => {
		const { storage } = memoryStorage();
		const { startHeldPass, firstProgressItem } = makeService(storage);
		const pass = startHeldPass();
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(await firstProgressItem()).toMatchObject({ type: "progress" });
		await pass.finish();
	});

	test("keeps a refresh quiet before the first build reaches the commit", async () => {
		const { storage } = memoryStorage();
		const { service, startHeldPass, firstProgressItem } = makeService(storage);
		await service.updateIndex({ force: true, catalogName: "docs" });

		const pass = startHeldPass();
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(await firstProgressItem()).toEqual({ type: "done" });
		await pass.finish();
	});

	test("writes the mark to disk only with the index commit", async () => {
		const { storage, files } = memoryStorage();
		const { service, commit, commitIndex } = makeService(storage);
		await service.updateIndex({ force: true, catalogName: "docs" });

		expect(files.size).toBe(0);

		await commitIndex();

		expect(commit).toHaveBeenCalled();
		expect(JSON.parse(files.get("built-catalogs.json"))).toEqual(["/ws\ndocs"]);
	});

	test("keeps the mark off the disk when the commit fails", async () => {
		const { storage, files } = memoryStorage();
		const { service, commit, commitIndex } = makeService(storage);
		await service.updateIndex({ force: true, catalogName: "docs" });
		commit.mockRejectedValueOnce(new Error("disk full"));

		await expect(commitIndex()).rejects.toThrow("disk full");

		expect(files.size).toBe(0);
	});

	test("builds the catalog again with progress after a restart that came before the commit", async () => {
		const { storage } = memoryStorage();
		await makeService(storage).service.updateIndex({ force: true, catalogName: "docs" });

		const restarted = makeService(storage);
		const pass = restarted.startHeldPass();
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(await restarted.firstProgressItem()).toMatchObject({ type: "progress" });
		await pass.finish();
	});

	test("drops the mark and retains the shared parse cache when the catalog leaves the index", async () => {
		const { storage, files } = memoryStorage();
		const { service, catalogs, commitIndex } = makeService(storage);
		const dropCache = jest.spyOn(SearchCaches.prototype, "drop");
		await service.updateIndex({ force: true, catalogName: "docs" });
		await commitIndex();

		catalogs.get("docs").props = { hidden: true };
		await service.updateIndex({ force: true });
		await commitIndex();

		expect(JSON.parse(files.get("built-catalogs.json"))).toEqual([]);
		expect(dropCache).not.toHaveBeenCalled();
	});

	test("shows no progress on the portal while a built catalog changes", async () => {
		const { storage } = memoryStorage();
		const first = makeService(storage, { immediateIndexing: true });
		await first.service.updateIndex({ force: true, catalogName: "docs" });
		await first.commitIndex();

		const restarted = makeService(storage, { immediateIndexing: true });
		const change = restarted.startHeldChange();
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(await restarted.firstProgressItem()).toEqual({ type: "done" });
		await change.finish();
	});

	test("shows progress on the portal while a new catalog is added", async () => {
		const { storage } = memoryStorage();
		const { startHeldChange, firstProgressItem } = makeService(storage, { immediateIndexing: true });
		const change = startHeldChange();
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(await firstProgressItem()).toMatchObject({ type: "progress" });
		await change.finish();
	});

	test("leaves no mark for a pass that failed", async () => {
		const { storage, files } = memoryStorage();
		const { service, actualize, commitIndex } = makeService(storage);
		actualize.mockImplementationOnce(async () => {
			throw new Error("parser crashed");
		});

		await service.updateIndex({ force: true, catalogName: "docs" });
		await commitIndex();

		expect(files.get("built-catalogs.json") ?? "[]").toBe("[]");
		expect(await new BuiltCatalogs(storage).has("/ws", "docs")).toBe(false);
	});

	test("raises the index version after a pass and after a removal", async () => {
		const { storage } = memoryStorage();
		const { service, catalogs } = makeService(storage);
		const versions = [await service.indexVersion()];

		await service.updateIndex({ force: true, catalogName: "docs" });
		versions.push(await service.indexVersion());
		catalogs.get("docs").props = { hidden: true };
		await service.updateIndex({ force: true });
		versions.push(await service.indexVersion());

		expect(versions[1]).toBeGreaterThan(versions[0]);
		expect(versions[2]).toBeGreaterThan(versions[1]);
	});
});

describe("Built catalog marks", () => {
	test("leave a mark taken during the commit for the next commit", async () => {
		const { storage, files } = memoryStorage();
		const marks = new BuiltCatalogs(storage);
		marks.mark("/ws", "docs");

		const save = marks.prepareSave();
		marks.mark("/ws", "guide");
		await save();
		expect(JSON.parse(files.get("built-catalogs.json"))).toEqual(["/ws\ndocs"]);

		await marks.prepareSave()();
		expect(JSON.parse(files.get("built-catalogs.json"))).toEqual(["/ws\ndocs", "/ws\nguide"]);
	});

	test("keep a mark removed during the commit out of the file", async () => {
		const { storage, files } = memoryStorage();
		const marks = new BuiltCatalogs(storage);
		marks.mark("/ws", "docs");

		const save = marks.prepareSave();
		await marks.unmark("/ws", "docs");
		await save();
		await marks.prepareSave()();

		expect(JSON.parse(files.get("built-catalogs.json"))).toEqual([]);
		expect(await new BuiltCatalogs(storage).has("/ws", "docs")).toBe(false);
	});

	test("read a storage that failed to answer as no marks instead of failing every pass", async () => {
		const { storage } = memoryStorage();
		const flaky = { ...storage, exists: jest.fn().mockRejectedValueOnce(new Error("I/O error")) };

		expect(await new BuiltCatalogs(flaky).has("/ws", "docs")).toBe(false);
	});

	test("read an unreadable file as no marks", async () => {
		const { storage, files } = memoryStorage();
		files.set("built-catalogs.json", "{not json");

		expect(await new BuiltCatalogs(storage).has("/ws", "docs")).toBe(false);
	});
});
