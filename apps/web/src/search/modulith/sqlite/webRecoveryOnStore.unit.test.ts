/**
 * @jest-environment node
 */
import type { CatalogsDbRequest } from "@core/CatalogsDb/CatalogsDb";
import { ModulithService } from "@ext/serach/modulith/ModulithService";
import { SqliteCatalogTrees } from "@ext/serach/modulith/sqlite/SqliteCatalogTrees";
import { fakeWebModulithService } from "@ext/serach/modulith/test/fakeWebModulithService";
import { WasmSqliteDriver } from "./WasmSqliteDriver";
import { WebCatalogChangesStore } from "./WebCatalogChangesStore";

let mockStore: WebCatalogChangesStore;

jest.mock("@app/resolveModule/rustcall/WebCatalogChanges", () => ({
	...jest.requireActual("@app/resolveModule/rustcall/WebCatalogChanges"),
	webCatalogsDb: async (request: CatalogsDbRequest) => mockStore.handle(request),
	withWebIndex: <T>(run: () => Promise<T>) => run(),
}));

const KEY = "key";
const write = () => mockStore.handle({ kind: "dirty", paths: ["/mnt/docs/a/article.md"] });
const stateOf = () =>
	mockStore.handle({ kind: "search-state", key: KEY, catalogs: ["a", "b"] }) as {
		revision: number;
		indexed: boolean;
	};
/** What `updateIndex` confirms at the end of a pass: the revision it started from. */
const pass = (during?: () => void) => {
	const { revision } = stateOf();
	during?.();
	mockStore.handle({ kind: "search-saved", key: KEY, revision, catalogs: ["a", "b"], complete: true });
};

/** The service as the web runs it, on the real journal of writes; `updateIndex` is the pass. */
// biome-ignore-start lint/style/useNamingConvention: the service's private fields
const webService = (updateIndex: () => Promise<void>) =>
	fakeWebModulithService(
		{ getAllCatalogs: () => new Map() },
		{ lockIndexing: async () => () => {} },
		{
			_webSearchKey: async () => KEY,
			_removeCatalogFromIndex: async () => mockStore.invalidateSearch(),
			updateIndex: jest.fn(updateIndex),
		},
	);
// biome-ignore-end lint/style/useNamingConvention: the service's private fields

beforeEach(async () => {
	const { default: init } = await import("@sqlite.org/sqlite-wasm");
	const sqlite = await init();
	const driver = new WasmSqliteDriver(new sqlite.oo1.DB(":memory:"), sqlite.capi);
	mockStore = new WebCatalogChangesStore(driver, new SqliteCatalogTrees(driver));
});

describe("The catalogs the web's index answers for, on the journal of writes", () => {
	test("are not none when writes keep landing during the recovery: the index answers as it is", async () => {
		write();
		const service = webService(async () => pass(write));

		expect(await service.searchableWebCatalogs()).toBeUndefined();
		expect(stateOf().indexed).toBe(false);
	});

	test("are recovered again after a catalog is removed from the index", async () => {
		write();
		const service = webService(async () => pass());
		await service.searchableWebCatalogs();
		expect(stateOf().indexed).toBe(true);

		await Reflect.get(ModulithService.prototype, "_onCatalogRemove").call(service, "b");
		expect(stateOf().indexed).toBe(false);

		expect(await service.searchableWebCatalogs()).toBeUndefined();
		expect(stateOf().indexed).toBe(true);
	});

	test("are recovered again in a workspace whose confirmation another workspace took at the same revision", async () => {
		write();
		let current = "/mnt/docs";
		const searched = () => mockStore.handle({ kind: "search-state", key: current, catalogs: ["a", "b"] });
		const updateIndex = jest.fn(async () => {
			const { revision } = searched() as { revision: number };
			mockStore.handle({ kind: "search-saved", key: current, revision, catalogs: ["a", "b"], complete: true });
		});
		// biome-ignore-start lint/style/useNamingConvention: the service's private fields
		const service = fakeWebModulithService(
			{ path: () => current, getAllCatalogs: () => new Map() },
			{},
			{
				_getOrCreateState: async () => ({ path: current, lockIndexing: async () => () => {} }),
				_webSearchKey: async () => current,
				updateIndex,
			},
		);
		// biome-ignore-end lint/style/useNamingConvention: the service's private fields

		for (const workspace of ["/mnt/docs", "/mnt/default", "/mnt/docs"]) {
			current = workspace;
			expect(await service.searchableWebCatalogs()).toBeUndefined();
			expect(searched()).toMatchObject({ indexed: true });
		}
		expect(updateIndex).toHaveBeenCalledTimes(3);
	});
});
