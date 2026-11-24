import { createEventEmitter } from "@core/Event/EventEmitter";
import type { CatalogFilesUpdated } from "@core/FileStructue/Catalog/CatalogEvents";
import { getScopeSeparator } from "@ext/versioning/addScopeToPath";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";
import type { WorkspaceManagerEvents } from "@ext/workspace/WorkspaceManager";
import ApplicationCache, { ApplicationCacheZone } from "./ApplicationCache";

const docs = { workspacePath: "/workspace", catalogName: "docs" };
const handbook = { workspacePath: "/workspace", catalogName: "handbook" };

describe("ApplicationCache", () => {
	it("shares one in-flight load between concurrent callers", async () => {
		const cache = new ApplicationCache();
		let resolve: (value: string) => void;
		let loads = 0;
		const load = () => {
			loads++;
			return new Promise<string>((done) => {
				resolve = done;
			});
		};

		const first = cache.getOrCreate(ApplicationCacheZone.Navigation, docs, "same", load);
		const second = cache.getOrCreate(ApplicationCacheZone.Navigation, docs, "same", load);

		expect(loads).toBe(1);
		resolve!("result");
		await expect(Promise.all([first, second])).resolves.toEqual(["result", "result"]);
	});

	it("removes a rejected load so the next caller can retry", async () => {
		const cache = new ApplicationCache();
		let loads = 0;

		await expect(
			cache.getOrCreate(ApplicationCacheZone.Navigation, docs, "retry", async () => {
				loads++;
				throw new Error("failed");
			}),
		).rejects.toThrow("failed");

		await expect(
			cache.getOrCreate(ApplicationCacheZone.Navigation, docs, "retry", async () => {
				loads++;
				return "recovered";
			}),
		).resolves.toBe("recovered");
		expect(loads).toBe(2);
	});

	it("invalidates only entries belonging to the changed catalog", async () => {
		const cache = new ApplicationCache();
		let docsLoads = 0;
		let handbookLoads = 0;
		const getDocs = (key: string) =>
			cache.getOrCreate(ApplicationCacheZone.Navigation, docs, key, async () => ++docsLoads);
		const getHandbook = () =>
			cache.getOrCreate(ApplicationCacheZone.Navigation, handbook, "tree", async () => ++handbookLoads);

		await Promise.all([getDocs("first"), getDocs("second"), getDocs("third"), getHandbook()]);
		cache.invalidateCatalog(docs);
		await Promise.all([getDocs("first"), getDocs("second"), getDocs("third"), getHandbook()]);

		expect(docsLoads).toBe(6);
		expect(handbookLoads).toBe(1);
	});

	it("evicts the least recently used navigation entry", async () => {
		const cache = new ApplicationCache({ navigation: 2, revisions: 2 });
		let firstLoads = 0;
		const getFirst = () =>
			cache.getOrCreate(ApplicationCacheZone.Navigation, docs, "first", async () => ++firstLoads);

		await getFirst();
		await cache.getOrCreate(ApplicationCacheZone.Navigation, docs, "second", async () => "second");
		await getFirst();
		await cache.getOrCreate(ApplicationCacheZone.Navigation, docs, "third", async () => "third");
		await cache.getOrCreate(ApplicationCacheZone.Navigation, docs, "second", async () => "reloaded");

		expect(firstLoads).toBe(1);
		await expect(
			cache.getOrCreate(ApplicationCacheZone.Navigation, docs, "second", async () => "unexpected"),
		).resolves.toBe("reloaded");
	});

	it("reloads an entry after its TTL expires", async () => {
		const cache = new ApplicationCache({ navigation: 2, revisions: 2 }, { navigation: 10, revisions: 10 });
		let loads = 0;
		const read = () => cache.getOrCreate(ApplicationCacheZone.Navigation, docs, "ttl", async () => ++loads);

		await expect(read()).resolves.toBe(1);
		await new Promise((resolve) => setTimeout(resolve, 25));
		await expect(read()).resolves.toBe(2);
	});

	it("invalidates the changed catalog and clears all entries after a workspace switch", async () => {
		const catalogChangeCallbacks: ((change: CatalogFilesUpdated) => void)[] = [];
		const events = createEventEmitter<WorkspaceManagerEvents>();
		let workspacePath = "/first";
		const wm = {
			current: () => ({ path: () => workspacePath }),
			events,
			onCatalogChange: (callback: (change: CatalogFilesUpdated) => void) => catalogChangeCallbacks.push(callback),
			onCatalogAdd: () => undefined,
			onCatalogRemove: () => undefined,
		} as unknown as WorkspaceManager;
		const cache = new ApplicationCache();
		const scope = { workspacePath, catalogName: "docs" };
		let loads = 0;
		const read = () => cache.getOrCreate(ApplicationCacheZone.Navigation, scope, "tree", async () => ++loads);
		cache.mountWorkspace(wm);

		await read();
		catalogChangeCallbacks[0]({ catalog: { name: "docs" }, items: [] } as CatalogFilesUpdated);
		await read();
		workspacePath = "/second";
		await events.emit("workspace-changed", { workspace: {} as never });
		await read();

		expect(loads).toBe(3);
	});

	it("keeps the revisions of a catalog when its files change", async () => {
		const catalogChangeCallbacks: ((change: CatalogFilesUpdated) => void)[] = [];
		const wm = {
			current: () => ({ path: () => "/workspace" }),
			events: createEventEmitter<WorkspaceManagerEvents>(),
			onCatalogChange: (callback: (change: CatalogFilesUpdated) => void) => catalogChangeCallbacks.push(callback),
			onCatalogAdd: () => undefined,
			onCatalogRemove: () => undefined,
		} as unknown as WorkspaceManager;
		const cache = new ApplicationCache();
		let loads = 0;
		const read = () => cache.getOrCreate(ApplicationCacheZone.Revisions, docs, "commit-a", async () => ++loads);
		cache.mountWorkspace(wm);

		await read();
		catalogChangeCallbacks[0]({ catalog: { name: "docs" }, items: [] } as CatalogFilesUpdated);
		await read();

		expect(loads).toBe(1);
	});

	it("invalidates versioned scopes of a catalog without affecting sibling catalogs", async () => {
		const cache = new ApplicationCache();
		let versionLoads = 0;
		let siblingLoads = 0;
		const version = { workspacePath: "/workspace", catalogName: `docs${getScopeSeparator()}feature%2Ffoo` };
		const sibling = { workspacePath: "/workspace", catalogName: "docs-other" };
		const getVersion = () =>
			cache.getOrCreate(ApplicationCacheZone.Navigation, version, "tree", async () => ++versionLoads);
		const getSibling = () =>
			cache.getOrCreate(ApplicationCacheZone.Navigation, sibling, "tree", async () => ++siblingLoads);

		await Promise.all([getVersion(), getSibling()]);
		cache.invalidateCatalog(docs, [ApplicationCacheZone.Navigation]);
		await Promise.all([getVersion(), getSibling()]);

		expect(versionLoads).toBe(2);
		expect(siblingLoads).toBe(1);
	});

	it("invalidates only the matching version when given a scoped catalog name", async () => {
		const cache = new ApplicationCache();
		let baseLoads = 0;
		let v1Loads = 0;
		let v2Loads = 0;
		const v1 = { workspacePath: "/workspace", catalogName: `docs${getScopeSeparator()}v1` };
		const v2 = { workspacePath: "/workspace", catalogName: `docs${getScopeSeparator()}v2` };
		const getBase = () => cache.getOrCreate(ApplicationCacheZone.Navigation, docs, "tree", async () => ++baseLoads);
		const getV1 = () => cache.getOrCreate(ApplicationCacheZone.Navigation, v1, "tree", async () => ++v1Loads);
		const getV2 = () => cache.getOrCreate(ApplicationCacheZone.Navigation, v2, "tree", async () => ++v2Loads);

		await Promise.all([getBase(), getV1(), getV2()]);
		cache.invalidateCatalog(v1, [ApplicationCacheZone.Navigation]);
		await Promise.all([getBase(), getV1(), getV2()]);

		expect(baseLoads).toBe(1);
		expect(v1Loads).toBe(2);
		expect(v2Loads).toBe(1);
	});
});
