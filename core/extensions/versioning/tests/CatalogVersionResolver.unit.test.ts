import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import ApplicationCache from "@app/cache/ApplicationCache";
import type { AppConfig } from "@app/config/AppConfig";
import { createEventEmitter } from "@core/Event/EventEmitter";
import Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type CatalogEvents from "@core/FileStructue/Catalog/CatalogEvents";
import type Repository from "@ext/git/core/Repository/Repository";
import type { RepositoryEvents } from "@ext/git/core/Repository/Repository";
import Navigation from "@ext/navigation/catalog/main/logic/Navigation";
import CatalogVersionResolver from "@ext/versioning/events/CatalogVersionResolver";
import GitTreeFileProvider from "@ext/versioning/GitTreeFileProvider";
import type { Workspace, WorkspaceEvents } from "@ext/workspace/Workspace";

// biome-ignore lint/style/useNamingConvention: spies on the private method
type Updatable = { _updateCatalog: (catalog: Catalog) => Promise<void> };

const makeRepository = () => ({ events: createEventEmitter<RepositoryEvents>() });

const makeCatalog = (name: string, repo: ReturnType<typeof makeRepository>) =>
	({ name, repo: repo as unknown as Repository, props: {} }) as unknown as Catalog;

const mountResolver = () => {
	const events = createEventEmitter<WorkspaceEvents>();
	const resolver = new CatalogVersionResolver(
		{ events } as unknown as Workspace,
		{
			versioning: { enabled: true },
		} as AppConfig,
	);
	resolver.mount();

	const updated: string[] = [];
	jest.spyOn(resolver as unknown as Updatable, "_updateCatalog").mockImplementation(async (catalog) => {
		updated.push(catalog.name);
	});

	const addCatalog = (catalog: Catalog) => events.emit("add-catalog", { catalog });
	return { updated, addCatalog, events };
};

const sync = (repo: ReturnType<typeof makeRepository>) =>
	repo.events.emit("sync", {} as Parameters<RepositoryEvents["sync"]>[0]);

describe("CatalogVersionResolver", () => {
	test("reads version entries only when requested and shares concurrent reads of a version", async () => {
		const events = createEventEmitter<WorkspaceEvents>();
		const refs = ["v1", "v2"].map((name) => ({ name, encodedName: name }));
		const repo = { ...makeRepository(), gvc: { getReferencesByGlob: jest.fn().mockResolvedValue(refs) } };
		const catalog = makeCatalog("docs", repo);
		Object.assign(catalog, {
			basePath: new Path("docs"),
			props: { versions: ["tags/*"] },
			upgrade: () => catalog,
		});
		const version = { setRepository: jest.fn(), setLoadCallback: jest.fn(), load: jest.fn() };
		const fs = { fp: { mount: jest.fn() }, getCatalogEntryByPath: jest.fn().mockResolvedValue(version) };
		const git = Object.create(GitTreeFileProvider.prototype) as GitTreeFileProvider;
		const update = jest.fn().mockResolvedValue(catalog);
		const workspace = {
			events,
			getContextlessCatalog: jest.fn().mockResolvedValue({ update }),
			getFileProvider: () => ({ at: () => git }),
			getFileStructure: () => fs,
		};
		const resolver = new CatalogVersionResolver(
			workspace as unknown as Workspace,
			{ versioning: { enabled: true } } as AppConfig,
		);
		resolver.mount();

		await events.emit("add-catalog", { catalog });

		expect(catalog.props.resolvedVersions).toEqual(refs);
		expect(fs.getCatalogEntryByPath).not.toHaveBeenCalled();
		const mutableEntry = { entry: catalog };
		const mutableCatalog = { catalog };
		version.load.mockResolvedValue(catalog);
		await Promise.all([
			events.emit("on-catalog-entry-resolve", { mutableEntry, name: "docs:v2", metadata: "v2" }),
			events.emit("on-catalog-resolve", { mutableCatalog, metadata: "v2" }),
		]);

		expect(fs.getCatalogEntryByPath).toHaveBeenCalledTimes(1);
		expect(fs.getCatalogEntryByPath.mock.calls[0][0]).toEqual(new Path("docs:v2"));
		expect(mutableEntry.entry).toBe(version);
		expect(version.setRepository).toHaveBeenCalledWith(repo);
		expect(version.load).toHaveBeenCalledTimes(1);

		const loadedVersion = { events: createEventEmitter<CatalogEvents>(), setRepository: jest.fn() };
		version.setLoadCallback.mock.calls[0][0](loadedVersion);
		expect(loadedVersion.setRepository).toHaveBeenCalledWith(repo, false);
		await loadedVersion.events.emit("update", { catalog: loadedVersion as unknown as Catalog });
		expect(workspace.getContextlessCatalog).toHaveBeenCalledWith("docs");
		expect(update).toHaveBeenCalledTimes(1);
	});

	test("invalidates cached version navigation after sync updates versions", async () => {
		const events = createEventEmitter<WorkspaceEvents>();
		const refs = [{ kind: "branch", name: "feature/foo", encodedName: "feature%2Ffoo" }];
		const repo = { ...makeRepository(), gvc: { getReferencesByGlob: jest.fn().mockResolvedValue(refs) } };
		const catalog = makeCatalog("docs", repo);
		Object.assign(catalog, { basePath: new Path("docs"), props: { versions: ["feature/*"] } });

		const getCatalogEntryByPath = jest.fn(async (path: Path) => {
			const loaded = {
				name: path.value,
				props: {},
				setRepository: jest.fn(),
				events: createEventEmitter(),
				getRootCategory: jest.fn(),
				getCategoryItems: () => [],
				load: async () => loaded,
			};
			return {
				setRepository: jest.fn(),
				setLoadCallback: jest.fn(),
				load: async () => loaded,
			};
		});
		const fs = { fp: { mount: jest.fn() }, getCatalogEntryByPath };
		const git = Object.create(GitTreeFileProvider.prototype) as GitTreeFileProvider;
		const workspace = {
			events,
			path: () => "/workspace",
			getFileProvider: () => ({ at: () => git }),
			getFileStructure: () => fs,
		};
		const cache = new ApplicationCache();
		new CatalogVersionResolver(
			workspace as unknown as Workspace,
			{ versioning: { enabled: true } } as AppConfig,
			cache,
		).mount();

		const nav = new Navigation({
			cache,
			contextKey: "reader",
			workspacePath: "/workspace",
		});
		const build = jest.fn();
		const token = nav.events.on("before-build-nav-tree", build);
		const openVersion = async () => {
			const mutableCatalog = { catalog };
			await events.emit("on-catalog-resolve", { mutableCatalog, metadata: "feature%2Ffoo" });
			await nav.getCatalogNav(mutableCatalog.catalog, "");
			return mutableCatalog.catalog;
		};

		await events.emit("add-catalog", { catalog });
		const first = await openVersion();
		await openVersion();
		expect(build).toHaveBeenCalledTimes(1);

		await sync(repo);
		const second = await openVersion();
		expect(second).not.toBe(first);
		expect(build).toHaveBeenCalledTimes(2);
		nav.events.off(token);
	});

	test("после перезагрузки каталога sync репозитория обновляет только текущий экземпляр каталога", async () => {
		const { updated, addCatalog } = mountResolver();

		// Workspace._reloadCatalog re-adds a freshly read catalog with the same repository instance
		const repo = makeRepository();
		await addCatalog(makeCatalog("first", repo));
		await addCatalog(makeCatalog("second", repo));
		await addCatalog(makeCatalog("third", repo));
		updated.length = 0;

		await sync(repo);

		expect(updated).toEqual(["third"]);
	});

	test("каталоги с разными репозиториями обновляются каждый по своему sync", async () => {
		const { updated, addCatalog } = mountResolver();

		const repoA = makeRepository();
		const repoB = makeRepository();
		await addCatalog(makeCatalog("a", repoA));
		await addCatalog(makeCatalog("b", repoB));
		updated.length = 0;

		await sync(repoA);
		await sync(repoB);

		expect(updated).toEqual(["a", "b"]);
	});
});

test("keeps catalog resolution subscribed after collection and another workspace listener", async () => {
	setFlagsFromString("--expose-gc");
	const collectGarbage = runInNewContext("gc") as () => void;
	const { updated, addCatalog, events } = mountResolver();
	await new Promise((resolve) => setTimeout(resolve, 0));
	collectGarbage();
	events.on("add-catalog", () => {});
	await addCatalog(makeCatalog("after-collection", makeRepository()));
	expect(updated).toEqual(["after-collection"]);
});
