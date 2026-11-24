// biome-ignore-all lint/style/useNamingConvention: the test stubs private ModulithService members

import type { Dependency } from "@core/ContentCache/Dependency";
import Path from "@core/FileProvider/Path/Path";
import type { FsEventDto } from "@ext/Watchers/FsEvent";
import { BuiltCatalogs, unsavedBuiltCatalogs } from "./BuiltCatalogs";
import { type CachedSearchArticle, SearchCaches } from "./cache/SearchCaches";
import { ModulithService } from "./ModulithService";

const catalog = (name: string) => ({
	name,
	basePath: new Path(name),
	props: {},
	behavior: {},
	getItemRefPath: (path: Path) => new Path(name).join(path),
});
const read = (path: string): Dependency => ({ kind: "file", key: path, fingerprint: "x" });
const changed = (path: string) => ({ ref: { path: new Path(path) } });
const value: CachedSearchArticle = { title: "", resources: [] };

const makeService = async (readsByCatalog: Record<string, string[]>) => {
	const catalogs = new Map(["docs", "guide", "other"].map((name) => [name, catalog(name)]));
	const workspace = {
		path: () => "/ws",
		getAllCatalogs: () => catalogs,
		getContextlessCatalog: async (name: string) => catalogs.get(name),
		getFileProvider: () => ({}),
	};
	const caches = new SearchCaches(undefined);
	for (const [name, paths] of Object.entries(readsByCatalog))
		(await caches.cacheOf("/ws", name, "recipe")).put(`${name}#article`, value, {
			list: paths.map(read),
			complete: true,
		});

	const service = new ModulithService({
		wm: { current: () => workspace },
		localClient: { commit: jest.fn(async () => {}) },
		builtCatalogs: new BuiltCatalogs(unsavedBuiltCatalogs),
		caches,
		immediateIndexing: true,
	} as never);
	const internals = service as never as Record<string, (...args: unknown[]) => Promise<void>>;
	jest.spyOn(internals, "_beginUpdate").mockImplementation(() => undefined);
	jest.spyOn(internals, "_endUpdate").mockImplementation(() => undefined);
	jest.spyOn(internals, "_updateBothClients").mockImplementation(async () => undefined);
	const actualize = jest.spyOn(internals, "_actualizeCatalogImpl").mockImplementation(async () => undefined);

	return {
		change: (name: string, paths: string[] = [], versions?: object) =>
			internals._onCatalogFilesUpdated({ catalog: catalogs.get(name), items: paths.map(changed), versions }),
		fsChange: (name: string, events: FsEventDto[]) => internals._onFsChange(name, events),
		add: (name: string) => internals._onCatalogAdd(catalogs.get(name)),
		actualized: () => actualize.mock.calls.map((call) => (call[3] as { name: string }).name),
	};
};

describe("Catalogs that read another catalog's files", () => {
	test("are checked again after a change of a file they read", async () => {
		const { change, actualized } = await makeService({
			docs: ["docs/.gramax/fragments/f.md"],
			guide: ["docs/.gramax/fragments/f.md"],
			other: ["other/a.md"],
		});

		await change("docs", ["docs/.gramax/fragments/f.md"]);

		expect(actualized()).toEqual(["docs", "guide"]);
	});

	test("are left alone after a change of a file they did not read", async () => {
		const { change, actualized } = await makeService({ guide: ["docs/.gramax/fragments/f.md"] });

		await change("docs", ["docs/b.md"]);

		expect(actualized()).toEqual(["docs"]);
	});

	test("are checked again after a change that names no files, if they read anything of the catalog", async () => {
		const { change, actualized } = await makeService({ guide: ["docs/schema.yaml"], other: ["other/a.md"] });

		await change("docs");

		expect(actualized()).toEqual(["docs", "guide"]);
	});

	test("are found by the workspace path of a file git changed, which git names inside the repository", async () => {
		const { change, actualized } = await makeService({ guide: ["docs/.gramax/fragments/f.md"] });

		await change("docs", [".gramax/fragments/f.md"], { from: "a", to: "b" });

		expect(actualized()).toEqual(["docs", "guide"]);
	});

	test("are not checked again when a catalog is merely loaded or reloaded", async () => {
		const { add, actualized } = await makeService({ guide: ["docs/schema.yaml"] });

		await add("docs");

		expect(actualized()).toEqual(["docs"]);
	});

	test("are checked again, the catalog's own included, after a diagram file they read changed on disk", async () => {
		const { fsChange, actualized } = await makeService({
			docs: ["docs/flow.mermaid"],
			guide: ["docs/flow.mermaid"],
			other: ["other/flow.mermaid"],
		});

		await fsChange("docs", [{ relPath: "docs/flow.mermaid", kind: { type: "modified" } }]);

		expect(actualized()).toEqual(["docs", "guide"]);
	});

	test("are found by either name of a renamed file", async () => {
		const { fsChange, actualized } = await makeService({ guide: ["docs/old.mermaid"] });

		await fsChange("docs", [{ relPath: "docs/new.mermaid", kind: { type: "renamed", from: "docs/old.mermaid" } }]);

		expect(actualized()).toEqual(["guide"]);
	});

	test("are all checked again when the watcher lost track of a catalog's files", async () => {
		const { fsChange, actualized } = await makeService({ guide: ["docs/schema.yaml"], other: ["other/a.md"] });

		await fsChange("docs", [{ relPath: "", kind: { type: "rescan" } }]);

		expect(actualized()).toEqual(["guide"]);
	});

	test("ignore a file on disk no entry read", async () => {
		const { fsChange, actualized } = await makeService({ docs: ["docs/flow.mermaid"] });

		await fsChange("docs", [{ relPath: "docs/other.mermaid", kind: { type: "modified" } }]);

		expect(actualized()).toEqual([]);
	});
});
