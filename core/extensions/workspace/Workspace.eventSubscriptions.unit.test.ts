/** @jest-environment node */

import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import ApplicationCache, { ApplicationCacheZone } from "@app/cache/ApplicationCache";
import { createEventEmitter, type Event } from "@core/Event/EventEmitter";
import Path from "@core/FileProvider/Path/Path";
import { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type CatalogEvents from "@core/FileStructue/Catalog/CatalogEvents";
import { Category } from "@core/FileStructue/Category/Category";
import YamlFileConfig from "@core/utils/YamlFileConfig";
import { handleFsEvents } from "@ext/Watchers/FsEventsHandler";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { Workspace } from "@ext/workspace/Workspace";
import type { WorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import WorkspaceManager, {
	type WorkspaceConfigWithCatalogs,
	type WorkspaceManagerConfig,
} from "@ext/workspace/WorkspaceManager";

setFlagsFromString("--expose-gc");
const collectGarbage = runInNewContext("gc") as () => void;

const collectTokens = async () => {
	await new Promise((done) => setImmediate(done));
	collectGarbage();
};

const makeCatalog = () =>
	({
		name: "docs",
		basePath: new Path("docs"),
		events: createEventEmitter<CatalogEvents>(),
		onBasePathChange: () => () => {},
		setRepository: jest.fn(),
	}) as unknown as Catalog;

const setup = () => {
	const fp = { createRootPathIfNeed: async () => {} };
	const rp = {
		events: createEventEmitter<Event<"before-connect-repository", { catalog: Catalog }>>(),
		getRepositoryByPath: async () => ({}),
	};
	const WorkspaceClass = Workspace as unknown as new (...args: unknown[]) => Workspace;
	const first = new WorkspaceClass("/first", null, { fp }, rp, null);
	const second = new WorkspaceClass("/second", null, { fp }, rp, null);
	const config = YamlFileConfig.dummy<WorkspaceManagerConfig>();
	config.set("latest-workspace", "/first");
	const manager = new WorkspaceManager(
		() => fp as never,
		() => {},
		() => [],
		rp as never,
		{ isReadOnly: true } as never,
		config,
	);
	const workspaces = Reflect.get(manager, "_workspaces") as Map<string, WorkspaceConfigWithCatalogs>;
	for (const workspace of [first, second])
		workspaces.set(workspace.path(), { catalogNames: [], config: YamlFileConfig.dummy<WorkspaceConfig>() });
	jest.spyOn(manager, "saveWorkspaces").mockResolvedValue(undefined);
	const init = jest
		.spyOn(Workspace, "init")
		.mockImplementation(async ({ path }) => (path === "/first" ? first : second));
	return { first, second, manager, rp, init, workspaces };
};

const gate = () => {
	let open: () => void;
	const wait = new Promise<void>((resolve) => {
		open = resolve;
	});
	return { wait, open };
};

const setupCatalogWorkspace = () => {
	const folders = new Set(["docs", "other"]);
	const move = async (from: Path, to: Path) => {
		if (!folders.delete(from.value)) throw new Error(`Missing folder: ${from.value}`);
		folders.add(to.value);
	};
	const fp = {
		rootPath: new Path("/first"),
		getItemRef: (path: Path) => ({ path, storageId: "disk" }),
		at: () => fp,
		exists: async () => false,
		isReadOnly: false,
		move: jest.fn(move),
	};
	const makeRepo = (path: Path) => ({
		path,
		peekState: async () => ({ value: undefined }),
		gvc: {
			events: createEventEmitter<Event<"files-changed", { items: { path: Path; status: FileStatus }[] }>>(),
		},
		events: createEventEmitter(),
		subscribeFpEvents: () => {},
		unsubscribeEvents: () => {},
		resetCachedStatus: () => {},
	});
	const fs = {
		fp,
		events: createEventEmitter(),
		catalogRegistry: { resolve: () => null, reservedNameError: () => null, folders: [] },
		assertCatalogWritable: jest.fn(async () => {}),
		saveCatalog: jest.fn(async () => {}),
		getCatalogByPath: jest.fn(async (path: Path): Promise<Catalog> => {
			if (!folders.has(path.value)) throw new Error(`Missing folder: ${path.value}`);
			return makeCatalog(path);
		}),
	};
	const makeCatalog = (path: Path) => {
		const root = new Category({
			ref: fp.getItemRef(path.join(new Path(".doc-root.yaml"))),
			parent: null,
			fs: fs as never,
			content: "",
			items: [],
			directory: path,
			props: {},
			logicPath: path.value,
			lastModified: 0,
		});
		return new Catalog({
			name: path.value,
			root,
			rootCaterogyRef: root.ref,
			basePath: path,
			fp: fp as never,
			fs: fs as never,
			isReadOnly: false,
		});
	};
	const WorkspaceClass = Workspace as unknown as new (...args: unknown[]) => Workspace;
	const config = YamlFileConfig.dummy<WorkspaceConfig>();
	const workspace = new WorkspaceClass(
		"/first",
		config,
		fs,
		{ getRepositoryByPath: async (path: Path) => makeRepo(path) },
		null,
	);
	const repo = makeRepo(new Path("docs"));
	const catalog = makeCatalog(repo.path);
	const reload = () =>
		repo.gvc.events.emit("files-changed", {
			items: [{ path: new Path("docs/a.md"), status: FileStatus.modified }],
		});
	return { catalog, config, fs, fp, move, reload, repo, workspace };
};

afterEach(() => jest.restoreAllMocks());

describe("Workspace subscription lifetimes", () => {
	test("keeps navigation invalidation connected after GC and later subscriptions", async () => {
		const { first, manager } = setup();
		await manager.setWorkspace("/first");
		const catalog = makeCatalog();
		await first.addCatalog(catalog);
		const cache = new ApplicationCache();
		cache.mountWorkspace(manager);
		let loads = 0;
		const read = () =>
			cache.getOrCreate(
				ApplicationCacheZone.Navigation,
				{ workspacePath: "/first", catalogName: "docs" },
				"tree",
				async () => ++loads,
			);
		await expect(read()).resolves.toBe(1);

		await collectTokens();
		const catalogToken = catalog.events.on("files-changed", () => {});
		const workspaceToken = first.events.on("catalog-changed", () => {});
		await catalog.events.emit("files-changed", { catalog, items: [] });
		catalog.events.off(catalogToken);
		first.events.off(workspaceToken);

		await expect(read()).resolves.toBe(2);
	});

	test("re-registering a catalog forwards its changes once", async () => {
		const { first } = setup();
		const catalog = makeCatalog();
		await first.addCatalog(catalog);
		await first.addCatalog(catalog);
		const changed = jest.fn();
		const token = first.events.on("catalog-changed", changed);

		await catalog.events.emit("files-changed", { catalog, items: [] });

		expect(changed).toHaveBeenCalledTimes(1);
		first.events.off(token);
	});

	test("a replaced catalog no longer forwards changes", async () => {
		const { first } = setup();
		const previous = makeCatalog();
		const current = makeCatalog();
		await first.addCatalog(previous);
		await first.addCatalog(current);
		const changed = jest.fn();
		const token = first.events.on("catalog-changed", changed);

		await previous.events.emit("files-changed", { catalog: previous, items: [] });
		await current.events.emit("files-changed", { catalog: current, items: [] });

		expect(changed).toHaveBeenCalledTimes(1);
		expect(changed).toHaveBeenCalledWith({ catalog: current, items: [] });
		first.events.off(token);
	});

	test("switching workspaces detaches the previous workspace and does not duplicate callbacks", async () => {
		const { first, second, manager } = setup();
		const changed = jest.fn();
		manager.onCatalogChange(changed);
		await manager.setWorkspace("/first");
		await manager.setWorkspace("/second");
		await manager.setWorkspace("/first");
		const catalog = makeCatalog();

		await second.events.emit("catalog-changed", { catalog, items: [] });
		await first.events.emit("catalog-changed", { catalog, items: [] });

		expect(changed).toHaveBeenCalledTimes(1);
	});

	test("keeps repository connection forwarding after GC", async () => {
		const { first, manager, rp } = setup();
		await manager.setWorkspace("/first");
		const connected = jest.fn();
		const token = first.events.on("before-connect-repository", connected);
		await collectTokens();
		const other = rp.events.on("before-connect-repository", () => {});
		const catalog = makeCatalog();

		await rp.events.emit("before-connect-repository", { catalog });

		expect(connected).toHaveBeenCalledWith({ catalog });
		rp.events.off(other);
		first.events.off(token);
	});

	test("removing the last workspace detaches its callbacks and releases the workspace", async () => {
		const { first, manager, workspaces } = setup();
		workspaces.delete("/second");
		await manager.setWorkspace("/first");
		new ApplicationCache().mountWorkspace(manager);
		const changed = jest.fn();
		manager.onCatalogChange(changed);

		await manager.removeWorkspace("/first");

		expect(manager.maybeCurrent()).toBeNull();
		expect(Reflect.get(manager, "_workspaceSubscriptions")).toBeUndefined();
		await expect(first.events.emit("catalog-changed", { catalog: makeCatalog(), items: [] })).resolves.toBe(true);
		expect(changed).not.toHaveBeenCalled();
	});

	test("removing an inactive workspace keeps the active workspace connected", async () => {
		const { first, manager } = setup();
		const catalog = makeCatalog();
		await manager.setWorkspace("/first");
		const changed = jest.fn();
		manager.onCatalogChange(changed);

		await manager.removeWorkspace("/second");
		await first.events.emit("catalog-changed", { catalog, items: [] });

		expect(manager.current()).toBe(first);
		expect(changed).toHaveBeenCalledTimes(1);
	});

	test("a failed switch leaves the active workspace connected", async () => {
		const { first, manager, init } = setup();
		const changed = jest.fn();
		manager.onCatalogChange(changed);
		await manager.setWorkspace("/first");
		init.mockRejectedValueOnce(new Error("workspace cannot be opened"));

		await expect(manager.setWorkspace("/second")).rejects.toThrow("workspace cannot be opened");
		const catalog = makeCatalog();
		await first.events.emit("catalog-changed", { catalog, items: [] });

		expect(manager.current()).toBe(first);
		expect(changed).toHaveBeenCalledTimes(1);
	});

	test("repository changes invalidate navigation through the live replacement catalog", async () => {
		const { catalog, reload, repo, workspace } = setupCatalogWorkspace();
		await workspace.addCatalog(catalog, repo as never);
		const cache = new ApplicationCache();
		const scope = { workspacePath: "/first", catalogName: "docs" };
		let loads = 0;
		const read = () => cache.getOrCreate(ApplicationCacheZone.Navigation, scope, "tree", async () => ++loads);
		await expect(read()).resolves.toBe(1);
		const changed = jest.fn(() => cache.invalidateCatalog(scope));
		const token = workspace.events.on("catalog-changed", changed);

		await reload();

		expect(changed).toHaveBeenCalledTimes(1);
		const replacement = await workspace.getContextlessCatalog("docs");
		expect(replacement).not.toBe(catalog);
		expect(changed).toHaveBeenCalledWith(expect.objectContaining({ catalog: replacement }));
		await expect(read()).resolves.toBe(2);
		workspace.events.off(token);
	});

	test("an edit invalidated by a Git reload cannot move its folder", async () => {
		const { catalog, fs, fp, reload, repo, workspace } = setupCatalogWorkspace();
		await workspace.addCatalog(catalog, repo as never);
		const writing = gate();
		const ready = gate();
		fs.assertCatalogWritable.mockImplementationOnce(async () => {
			writing.open();
			await ready.wait;
		});

		const editing = catalog.updateProps({ title: "Edited", url: "renamed" }, null);
		await writing.wait;
		await reload();
		const current = await workspace.getContextlessCatalog("docs");
		expect(current).not.toBe(catalog);
		const rejected = expect(editing).rejects.toThrow();
		ready.open();
		await rejected;

		expect(fp.move).not.toHaveBeenCalled();
		expect(fs.saveCatalog).not.toHaveBeenCalled();
		expect(Array.from(workspace.getAllCatalogs().keys())).toEqual(["docs"]);
		await current.updateProps({ title: "Edited", url: "renamed" }, null);
		expect(Array.from(workspace.getAllCatalogs().keys())).toEqual(["renamed"]);
		expect((await workspace.getContextlessCatalog("renamed")).repo.path.value).toBe("renamed");
	});

	test("a rename reserves the folder and destination before saving properties", async () => {
		const { catalog, fs, fp, reload, repo, workspace } = setupCatalogWorkspace();
		await workspace.addCatalog(catalog, repo as never);
		const other = await fs.getCatalogByPath(new Path("other"));
		await workspace.addCatalog(other);
		fs.getCatalogByPath.mockClear();
		const saving = gate();
		const ready = gate();
		fs.saveCatalog.mockImplementationOnce(async () => {
			saving.open();
			await ready.wait;
		});
		const added = workspace.events.on("add-catalog", async ({ catalog }) => {
			await catalog.update();
		});

		const editing = catalog.updateProps({ title: "Edited", url: "renamed" }, null);
		await saving.wait;
		await reload();
		await expect(other.updateName("RENAMED")).rejects.toThrow();
		expect(fp.move).not.toHaveBeenCalled();
		ready.open();
		await editing;

		expect(Array.from(workspace.getAllCatalogs().keys())).toEqual(["other", "renamed"]);
		expect(fs.getCatalogByPath.mock.calls.map(([path]) => path.value)).toEqual(["renamed"]);
		workspace.events.off(added);
	});

	test("a failed move frees its destination for a retry", async () => {
		const { catalog, fp, repo, workspace } = setupCatalogWorkspace();
		await workspace.addCatalog(catalog, repo as never);
		fp.move.mockRejectedValueOnce(new Error("move failed"));

		await expect(catalog.updateName("renamed")).rejects.toThrow("move failed");
		expect(Array.from(workspace.getAllCatalogs().keys())).toEqual(["docs"]);
		await expect(catalog.updateName("renamed")).resolves.toMatchObject({ name: "renamed" });
		expect(Array.from(workspace.getAllCatalogs().keys())).toEqual(["renamed"]);
	});

	test("persists both layout views only after the catalog folder moves", async () => {
		const { catalog, config, fp, repo, workspace } = setupCatalogWorkspace();
		await workspace.addCatalog(catalog, repo as never);
		const item = { type: "catalog" as const, name: "docs" };
		const section = { type: "section" as const, id: "section", title: "Docs", items: [item] };
		config.set("layout", { items: [section], personal: { items: [item] } });
		const save = jest.spyOn(config, "save");
		fp.move.mockRejectedValueOnce(new Error("move failed"));

		await expect(catalog.updateProps({ url: "guide" }, null)).rejects.toThrow("move failed");
		expect(save).not.toHaveBeenCalled();

		await catalog.updateProps({ url: "guide" }, null);
		const renamed = { ...item, name: "guide" };
		expect(config.get("layout")).toEqual({
			items: [{ ...section, items: [renamed] }],
			personal: { items: [renamed] },
		});
		expect(save).toHaveBeenCalledTimes(1);
	});

	test.each([
		["Git change", true, ({ reload }) => reload()],
		[
			"workspace refresh mixed with Git changes",
			false,
			async ({ workspace, reload }) => {
				await reload();
				await workspace.refreshCatalog("docs");
				await reload();
			},
		],
		[
			"watcher create event",
			true,
			({ workspace }) =>
				handleFsEvents({
					events: [{ relPath: "docs/a.md", kind: { type: "created" } }],
					catalogName: "",
					workspace,
					sitePresenterFactory: null,
					ctx: null,
				}),
		],
	] satisfies [string, boolean, (fixture: ReturnType<typeof setupCatalogWorkspace>) => Promise<unknown>][])(
		"%s during a failed move reloads the original tree after the move settles",
		async (_name, keepsRepo, request) => {
			const fixture = setupCatalogWorkspace();
			const { catalog, fs, fp, repo, workspace } = fixture;
			await workspace.addCatalog(catalog, repo as never);
			const moving = gate();
			const ready = gate();
			fp.move.mockImplementationOnce(async () => {
				moving.open();
				await ready.wait;
				throw new Error("move failed");
			});
			const read = fs.getCatalogByPath.getMockImplementation();
			fs.getCatalogByPath.mockImplementationOnce(async (path) => {
				const updated = await read(path);
				updated.getRootCategory().props.title = "New title on disk";
				return updated;
			});
			const add = workspace.events.on("add-catalog", async ({ catalog }) => {
				await catalog.update();
			});

			const editing = expect(catalog.updateName("renamed")).rejects.toThrow("move failed");
			await moving.wait;
			await request(fixture);
			await request(fixture);
			expect(fs.getCatalogByPath).not.toHaveBeenCalled();
			ready.open();
			await editing;

			expect(fs.getCatalogByPath.mock.calls.map(([path]) => path.value)).toEqual(["docs"]);
			const current = await workspace.getContextlessCatalog("docs");
			expect(current.getRootCategory().props.title).toBe("New title on disk");
			if (keepsRepo) expect(current.repo).toBe(repo);
			else expect(current.repo).not.toBe(repo);
			workspace.events.off(add);
		},
	);

	test("a rename reading the moved docroot honors a pending full workspace refresh", async () => {
		const { catalog, fs, fp, repo, workspace } = setupCatalogWorkspace();
		await workspace.addCatalog(catalog, repo as never);
		const saving = gate();
		const ready = gate();
		fs.saveCatalog.mockImplementationOnce(async () => {
			saving.open();
			await ready.wait;
		});
		fp.move.mockResolvedValueOnce(undefined); // The docroot file moves within the original folder first.
		const added = jest.fn();
		const add = workspace.events.on("add-catalog", ({ catalog }) => added(catalog.name, catalog.repo));
		const editing = catalog.updateProps(
			{ docroot: "nested", url: "renamed" },
			() => ({ updateOtherArticlesBatch: async () => {} }) as never,
		);
		await saving.wait;
		await workspace.refreshCatalog("docs");
		ready.open();
		await editing;

		expect(fs.getCatalogByPath.mock.calls.map(([path]) => path.value)).toEqual(["docs", "renamed"]);
		expect(added.mock.calls[0][0]).toBe("docs");
		expect(added.mock.calls[0][1]).not.toBe(repo);
		workspace.events.off(add);
	});

	test("a Git change after reading the destination refreshes the registered catalog", async () => {
		const { catalog, fs, repo, workspace } = setupCatalogWorkspace();
		await workspace.addCatalog(catalog, repo as never);
		const removed = jest.fn();
		const remove = workspace.events.on("remove-catalog", removed);
		const add = workspace.events.on("add-catalog", async ({ catalog }) => {
			await catalog.update();
			if (fs.getCatalogByPath.mock.calls.length === 1) {
				await catalog.repo.gvc.events.emit("files-changed", {
					items: [{ path: new Path("renamed/a.md"), status: FileStatus.modified }],
				});
			}
		});

		const renamed = await catalog.updateName("renamed");

		expect(fs.getCatalogByPath.mock.calls.map(([path]) => path.value)).toEqual(["renamed", "renamed"]);
		expect(removed).toHaveBeenCalledTimes(1);
		expect(renamed).toBe(await workspace.getContextlessCatalog("renamed"));
		workspace.events.off(add);
		workspace.events.off(remove);
	});

	test("a failed destination read restores the original folder and permits retry", async () => {
		const { catalog, fs, fp, repo, workspace } = setupCatalogWorkspace();
		await workspace.addCatalog(catalog, repo as never);
		fs.getCatalogByPath.mockRejectedValueOnce(new Error("could not read destination"));

		await expect(catalog.updateName("renamed")).rejects.toThrow("could not read destination");
		expect(fp.move.mock.calls.map(([from, to]) => [from.value, to.value])).toEqual([
			["docs", "renamed"],
			["renamed", "docs"],
		]);
		expect(catalog.basePath.value).toBe("docs");
		expect(Array.from(workspace.getAllCatalogs().keys())).toEqual(["docs"]);
		await expect(catalog.updateName("renamed")).resolves.toMatchObject({ name: "renamed" });
	});

	test("renaming commits both workspace keys before catalog notifications", async () => {
		const { catalog, fp, repo, workspace } = setupCatalogWorkspace();
		await workspace.addCatalog(catalog, repo as never);
		const removed = jest.fn();
		const remove = workspace.events.on("remove-catalog", removed);
		const add = workspace.events.on("add-catalog", () => {
			expect(Array.from(workspace.getAllCatalogs().keys())).toEqual(["renamed"]);
			throw new Error("notification failed");
		});

		await expect(catalog.updateName("renamed")).rejects.toThrow("notification failed");

		expect(removed).toHaveBeenCalledWith({ name: "docs" });
		expect(Array.from(workspace.getAllCatalogs().keys())).toEqual(["renamed"]);
		expect((await workspace.getContextlessCatalog("renamed")).repo.path.value).toBe("renamed");
		expect(catalog.name).toBe("renamed");
		expect(fp.move).toHaveBeenCalledTimes(1);
		workspace.events.off(remove);
		workspace.events.off(add);
	});

	test("a Git reload during the filesystem move does not reopen the old catalog", async () => {
		const { catalog, fs, fp, move, reload, repo, workspace } = setupCatalogWorkspace();
		await workspace.addCatalog(catalog, repo as never);
		const moving = gate();
		const ready = gate();
		fp.move.mockImplementationOnce(async (from, to) => {
			moving.open();
			await ready.wait;
			await move(from, to);
		});

		const editing = catalog.updateName("renamed");
		await moving.wait;
		const updating = reload();
		await new Promise((resolve) => setImmediate(resolve));
		ready.open();
		await Promise.all([editing, updating]);

		expect(Array.from(workspace.getAllCatalogs().keys())).toEqual(["renamed"]);
		expect(fs.getCatalogByPath.mock.calls.map(([path]) => path.value)).toEqual(["renamed"]);
	});
});
