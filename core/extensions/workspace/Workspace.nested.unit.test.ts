/** @jest-environment node */
// biome-ignore-all lint/style/useNamingConvention: the test reaches private Workspace members

import { createEventEmitter } from "@core/Event/EventEmitter";
import Path from "@core/FileProvider/Path/Path";
import BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import CatalogEntry from "@core/FileStructue/Catalog/CatalogEntry";
import type CatalogEvents from "@core/FileStructue/Catalog/CatalogEvents";
import CatalogRegistry from "@core/FileStructue/Catalog/CatalogRegistry";
import type FileStructure from "@core/FileStructue/FileStructure";
import { healthcheckEvents } from "@ext/git/core/GitCommands/errors/HealthcheckEvents";
import RepositoryHealthcheckHandler from "@ext/git/core/Repository/events/RepositoryHealthcheckHandler";
import type RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import type { ItemRefStatus } from "@ext/Watchers/model/ItemStatus";
import { Workspace } from "@ext/workspace/Workspace";

type WorkspaceInternals = {
	_onItemChanged(items: ItemRefStatus[]): Promise<void>;
	_initRepositories(entries: CatalogEntry[], fp: unknown): Promise<void>;
};

const makeCatalog = (name: string) => ({ name, repo: { path: new Path(name) }, setRepository: jest.fn() }) as never;

const makeEntry = (name: string, basePath: string, catalog: Catalog = makeCatalog(name)) =>
	new CatalogEntry({
		name,
		basePath: new Path(basePath),
		rootCaterogyRef: { path: new Path(basePath).join(new Path(".doc-root.yaml")), storageId: "disk" },
		props: {},
		load: async () => catalog,
		isReadOnly: false,
		fs: { events: {} } as FileStructure,
	});

const makeWorkspace = (rootDirs: string[] = []) => {
	const fp = {
		delete: jest.fn(async () => undefined),
		getItems: jest.fn(async () => rootDirs.map((name) => ({ name, isDirectory: () => true }))),
	};
	const fs = {
		fp,
		catalogRegistry: new CatalogRegistry(),
		getCatalogEntryByPath: jest.fn(async (path: Path) => makeEntry(path.value, path.value)),
	};
	const rp = {
		getRepositoryByPath: jest.fn(async (path: Path) => ({ path })),
		tryInitEntryCloningStatus: jest.fn(),
	};
	const WorkspaceClass = Workspace as unknown as new (...args: unknown[]) => Workspace;
	const workspace = new WorkspaceClass("/ws", null, fs, rp, null);
	return { workspace, internals: workspace as unknown as WorkspaceInternals, fp, fs, rp };
};

/** What `FileStructure.getCatalogByPath` would load: a catalog that `Workspace.addCatalog` can wire. */
const makeLoadedCatalog = (name: string, basePath: string) => {
	const catalog = {
		name,
		basePath: new Path(basePath),
		events: createEventEmitter<CatalogEvents>(),
		setRepository: jest.fn(),
		onBasePathChange: () => () => {},
		upgrade: async () => catalog,
		toCatalogRelativePath: (path: Path) => BaseCatalog.prototype.toCatalogRelativePath.call(catalog, path),
	};
	return catalog;
};

const change = (path: string, status = FileStatus.modified): ItemRefStatus => ({
	ref: { path: new Path(path), storageId: "disk" },
	status,
});

describe("Workspace with a catalog below its root", () => {
	const tools = makeCatalog("shared-kit");
	const docs = makeCatalog("docs");

	const setup = () => {
		const ctx = makeWorkspace();
		ctx.workspace.addCatalogEntry(makeEntry("shared-kit", ".workspace/tools", tools));
		ctx.workspace.addCatalogEntry(makeEntry("docs", "docs", docs));
		return ctx;
	};

	test("finds the catalog that owns a path by its folder, not by its name", () => {
		const { workspace } = setup();

		expect(workspace.getBaseCatalogByPath(new Path(".workspace/tools/fragments/a.md"))?.name).toBe("shared-kit");
		expect(workspace.getBaseCatalogByPath(new Path(".workspace/tools"))?.name).toBe("shared-kit");
		expect(workspace.getBaseCatalogByPath(new Path("docs/a.md"))?.name).toBe("docs");
		expect(workspace.getBaseCatalogByPath(new Path("shared-kit/a.md"))).toBeUndefined();
		expect(workspace.getBaseCatalogByPath(new Path(".workspace/toolsbox/a.md"))).toBeUndefined();
	});

	test("the deepest catalog folder owns the path", () => {
		const { workspace } = setup();
		workspace.addCatalogEntry(makeEntry("inner", "docs/inner"));

		expect(workspace.getBaseCatalogByPath(new Path("docs/inner/a.md"))?.name).toBe("inner");
		expect(workspace.getBaseCatalogByPath(new Path("docs/a.md"))?.name).toBe("docs");
	});

	test("routes a file change to the catalog whose folder holds it", async () => {
		const { workspace, internals } = setup();
		const changed = new Map<unknown, string[]>();
		workspace.events.on("catalog-changed", ({ catalog, items }) => {
			changed.set(
				catalog,
				items.map((i) => i.ref.path.value),
			);
		});

		await internals._onItemChanged([
			change(".workspace/tools/fragments/a.md"),
			change("docs/b.md"),
			change(".workspace/other/c.md"),
		]);

		expect(changed.get(tools)).toEqual([".workspace/tools/fragments/a.md"]);
		expect(changed.get(docs)).toEqual(["docs/b.md"]);
		expect(changed.size).toBe(2);
	});

	test("forgets the catalog when its folder is deleted", async () => {
		const { workspace, internals } = setup();

		await internals._onItemChanged([change(".workspace/tools", FileStatus.delete)]);

		expect(workspace.getAllCatalogs().has("shared-kit")).toBe(false);
		expect(workspace.getAllCatalogs().has("docs")).toBe(true);
	});

	test("opens the repository at the catalog folder", async () => {
		const { internals, rp } = makeWorkspace();

		await internals._initRepositories([makeEntry("shared-kit", ".workspace/tools")], {});

		expect(rp.getRepositoryByPath.mock.calls[0][0].value).toBe(".workspace/tools");
	});

	test("deletes the catalog folder when the catalog is removed", async () => {
		const { workspace, fp } = setup();

		await workspace.removeCatalog("shared-kit");

		expect(fp.delete).toHaveBeenCalledWith(new Path(".workspace/tools"), false);
		expect(workspace.getAllCatalogs().has("shared-kit")).toBe(false);
	});

	test("reconnects the catalog whose repository failed the healthcheck", async () => {
		const { workspace, rp } = setup();
		const handler = new RepositoryHealthcheckHandler(workspace, rp as unknown as RepositoryProvider);
		handler.mount();

		await healthcheckEvents.emit("healthcheck-failed", { repoPath: "/ws/.workspace/tools", error: new Error() });

		expect((tools as { setRepository: jest.Mock }).setRepository).toHaveBeenCalled();
		expect((docs as { setRepository: jest.Mock }).setRepository).not.toHaveBeenCalled();
	});

	test("a lookup walks the path's folders instead of every catalog", () => {
		const { workspace } = makeWorkspace();
		for (let i = 0; i < 100; i++) workspace.addCatalogEntry(makeEntry(`catalog-${i}`, `catalog-${i}`));
		workspace.getBaseCatalogByPath(new Path("catalog-0/a.md"));
		const basePathReads = jest.spyOn(BaseCatalog.prototype, "basePath", "get");

		for (let i = 0; i < 100; i++) workspace.getBaseCatalogByPath(new Path(`catalog-${i}/deep/a.md`));

		expect(basePathReads).not.toHaveBeenCalled();
		basePathReads.mockRestore();
	});

	test("replacing a catalog keeps its place, so walking the catalogs while reloading them ends", () => {
		const { workspace } = makeWorkspace();
		workspace.addCatalogEntry(makeEntry("a", "a"));
		workspace.addCatalogEntry(makeEntry("b", "b"));

		const visited: string[] = [];
		for (const entry of workspace.getAllCatalogs().values()) {
			visited.push(entry.name);
			if (visited.length > 4) break;
			workspace.addCatalogEntry(makeEntry(entry.name, entry.basePath.value));
		}

		expect(visited).toEqual(["a", "b"]);
		expect([...workspace.getAllCatalogs().keys()]).toEqual(["a", "b"]);
	});

	test("the lookup follows a catalog that moves to another folder", () => {
		class MovableEntry extends CatalogEntry {
			moveTo(folder: string) {
				this.basePath = new Path(folder);
			}
		}
		const { workspace } = makeWorkspace();
		const entry = new MovableEntry({
			name: "movable",
			basePath: new Path("old"),
			rootCaterogyRef: { path: new Path("old/.doc-root.yaml"), storageId: "disk" },
			props: {},
			load: async () => null,
			isReadOnly: false,
			fs: { events: {} } as FileStructure,
		});
		workspace.addCatalogEntry(entry);
		expect(workspace.getBaseCatalogByPath(new Path("old/a.md"))).toBe(entry);

		entry.moveTo("new");

		expect(workspace.getBaseCatalogByPath(new Path("new/a.md"))).toBe(entry);
		expect(workspace.getBaseCatalogByPath(new Path("old/a.md"))).toBeUndefined();
	});

	test("the lookup follows catalogs added, removed and moved", async () => {
		const { workspace } = setup();
		expect(workspace.getBaseCatalogByPath(new Path("added/a.md"))).toBeUndefined();

		workspace.addCatalogEntry(makeEntry("added", "added"));
		expect(workspace.getBaseCatalogByPath(new Path("added/a.md"))?.name).toBe("added");

		await workspace.removeCatalog("added", false);
		expect(workspace.getBaseCatalogByPath(new Path("added/a.md"))).toBeUndefined();

		const moved = makeLoadedCatalog("moved", "old");
		await workspace.addCatalog(moved as never);
		moved.basePath = new Path("new");
		await moved.events.emit("set-name", { catalog: moved as never, prev: "moved" });
		expect(workspace.getBaseCatalogByPath(new Path("new/a.md"))?.name).toBe("moved");
		expect(workspace.getBaseCatalogByPath(new Path("old/a.md"))).toBeUndefined();
	});
});

describe("Workspace finding a catalog created on disk", () => {
	test("does not take a folder the workspace scan skips for a catalog", async () => {
		const { workspace, internals, fs } = makeWorkspace([".workspace", "node_modules", "docs"]);

		await internals._onItemChanged([
			change(".workspace/tools/.doc-root.yaml", FileStatus.new),
			change("node_modules/pkg/.doc-root.yaml", FileStatus.new),
		]);

		expect(fs.getCatalogEntryByPath).not.toHaveBeenCalled();
		expect(workspace.getAllCatalogs().size).toBe(0);
	});

	test("adds a first-level catalog and reports its change in the same batch", async () => {
		const { workspace, internals, fs } = makeWorkspace(["docs"]);
		const docs = makeLoadedCatalog("docs", "docs");
		fs.getCatalogEntryByPath.mockResolvedValue(makeEntry("docs", "docs", docs as never));
		const changed: unknown[] = [];
		workspace.events.on("catalog-changed", ({ catalog }) => {
			changed.push(catalog);
		});

		await internals._onItemChanged([change("docs/.doc-root.yaml", FileStatus.new)]);

		expect(fs.getCatalogEntryByPath.mock.calls[0][0].value).toBe("docs");
		expect(workspace.getAllCatalogs().get("docs")).toBe(docs);
		expect(changed).toEqual([docs]);
	});
});

describe("Workspace deleting a catalog folder", () => {
	test("refuses a folder that holds another catalog and deletes nothing", async () => {
		const { workspace, fp } = makeWorkspace();
		workspace.addCatalogEntry(makeEntry("docs", "docs"));
		workspace.addCatalogEntry(makeEntry("inner", "docs/inner"));

		await expect(workspace.removeCatalog("docs")).rejects.toThrow("docs");

		expect(fp.delete).not.toHaveBeenCalled();
		expect([...workspace.getAllCatalogs().keys()]).toEqual(["docs", "inner"]);
	});

	test("refuses a folder holding another catalog's folder in any case, as on macOS and Windows", async () => {
		const { workspace, fp } = makeWorkspace();
		workspace.addCatalogEntry(makeEntry("docs", "docs"));
		workspace.addCatalogEntry(makeEntry("inner", "DOCS/inner"));

		await expect(workspace.removeCatalog("docs")).rejects.toThrow("docs");

		expect(fp.delete).not.toHaveBeenCalled();
	});

	test("deletes sibling folders that differ only in case, as on a case-sensitive disk", async () => {
		const { workspace, fp } = makeWorkspace();
		workspace.addCatalogEntry(makeEntry("upper", "Docs"));
		workspace.addCatalogEntry(makeEntry("lower", "docs"));

		await workspace.removeCatalog("upper");
		await workspace.removeCatalog("lower");

		expect(fp.delete).toHaveBeenNthCalledWith(1, new Path("Docs"), false);
		expect(fp.delete).toHaveBeenNthCalledWith(2, new Path("docs"), false);
	});

	test("refuses a folder that is not a folder inside the workspace", async () => {
		for (const folder of ["", ".", "./", "../escape", "a/../../escape", "/abs", "C:/abs"]) {
			const { workspace, fp } = makeWorkspace();
			workspace.addCatalogEntry(makeEntry("bad", folder));

			await expect(workspace.removeCatalog("bad")).rejects.toThrow();

			expect(fp.delete).not.toHaveBeenCalled();
			expect(workspace.getAllCatalogs().has("bad")).toBe(true);
		}
	});

	test("deletes a nested catalog's own folder, and forgets without deleting when asked to", async () => {
		const { workspace, fp } = makeWorkspace();
		workspace.addCatalogEntry(makeEntry("docs", "docs"));
		workspace.addCatalogEntry(makeEntry("inner", "docs/inner"));

		await workspace.removeCatalog("inner");
		expect(fp.delete).toHaveBeenCalledWith(new Path("docs/inner"), false);

		workspace.addCatalogEntry(makeEntry("inner", "docs/inner"));
		await workspace.removeCatalog("docs", false);
		expect(workspace.getAllCatalogs().has("docs")).toBe(false);
		expect(fp.delete).toHaveBeenCalledTimes(1);
	});
});
