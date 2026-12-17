import { ModulithService } from "@ext/serach/modulith/ModulithService";
import { fakeWebModulithService } from "@ext/serach/modulith/test/fakeWebModulithService";

type Checkpoint = {
	revision: number;
	indexed: boolean;
	dirty: boolean;
	catalogs: string[];
	retry?: string[];
	confirmedForKey?: boolean;
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The service as the web sees it: the checkpoints come from `answers` in turn, the last one stays. */
const webService = (
	answers: Checkpoint[],
	loaded: Record<string, { revision?: number; complete?: boolean }> = {},
	updateIndex = jest.fn(async () => {}),
	searchKey = { current: "key" },
) => {
	const refreshCatalog = jest.fn(async () => {});
	const recoverCatalogEntries = jest.fn(async () => {});
	const entries = new Map(
		Object.entries(loaded).map(([name, scan]) => [
			name,
			{ upgrade: () => ({ scan: { complete: scan.complete ?? true, revision: scan.revision } }) },
		]),
	);
	// biome-ignore-start lint/style/useNamingConvention: the service's private fields
	const service = fakeWebModulithService(
		{ getAllCatalogs: () => entries, refreshCatalog, recoverCatalogEntries },
		{ hasIndexedCatalog: () => true },
		{
			_webSearchKey: async () => searchKey.current,
			_webSearchCheckpoint: async () => {
				const answer = answers.length > 1 ? answers.shift() : answers[0];
				return { retry: [], confirmedForKey: true, ...answer };
			},
			updateIndex,
		},
	);
	// biome-ignore-end lint/style/useNamingConvention: the service's private fields
	return { service, updateIndex, refreshCatalog, recoverCatalogEntries };
};

describe("The catalogs the web's index answers for", () => {
	test("are all of them once every catalog is confirmed", async () => {
		const { service, updateIndex } = webService([
			{ revision: 3, indexed: true, dirty: false, catalogs: ["a", "b"] },
		]);

		expect(await service.searchableWebCatalogs()).toBeUndefined();
		expect(updateIndex).not.toHaveBeenCalled();
	});

	test("are found by a pass when nothing is dirty but nothing is confirmed either, as after a new parse recipe", async () => {
		const { service, updateIndex } = webService([
			{ revision: 3, indexed: false, dirty: false, catalogs: [] },
			{ revision: 3, indexed: true, dirty: false, catalogs: ["a", "b"] },
		]);

		expect(await service.searchableWebCatalogs()).toBeUndefined();
		expect(updateIndex).toHaveBeenCalledTimes(1);
	});

	test("leave out a catalog whose pass failed, and the pass is not repeated until another write", async () => {
		const { service, updateIndex } = webService([
			{ revision: 3, indexed: false, dirty: true, catalogs: [] },
			{ revision: 3, indexed: false, dirty: true, catalogs: ["a"] },
		]);

		expect(await service.searchableWebCatalogs()).toEqual(["a"]);
		expect(await service.searchableWebCatalogs()).toEqual(["a"]);
		expect(updateIndex).toHaveBeenCalledTimes(1);
	});

	test("are awaited by a search that comes while the recovery runs, not answered empty", async () => {
		let finish: () => void = () => {};
		const pass = new Promise<void>((resolve) => {
			finish = resolve;
		});
		const confirmed = { revision: 3, indexed: true, dirty: false, catalogs: ["a", "b"] };
		const answers = [{ revision: 3, indexed: false, dirty: true, catalogs: [] }];
		const { service, updateIndex } = webService(
			answers,
			{},
			jest.fn(async () => {
				await pass;
				answers.splice(0, answers.length, confirmed);
			}),
		);

		const first = service.searchableWebCatalogs();
		await flush();
		let answered = false;
		const second = service.searchableWebCatalogs().finally(() => {
			answered = true;
		});
		await flush();
		expect(answered).toBe(false);
		finish();

		expect(await first).toBeUndefined();
		expect(await second).toBeUndefined();
		expect(updateIndex).toHaveBeenCalledTimes(1);
	});

	test("are recovered again for a workspace whose confirmation another one took at the same revision", async () => {
		// One row of search_state: a pass confirms the index for its own key and so takes it from every other one.
		let current = "docs";
		let confirmedFor: string | undefined;
		const updateIndex = jest.fn(async () => {
			confirmedFor = current;
		});
		// biome-ignore-start lint/style/useNamingConvention: the service's private fields
		const service = fakeWebModulithService(
			{ path: () => `/mnt/${current}`, getAllCatalogs: () => new Map() },
			{ hasIndexedCatalog: () => true },
			{
				_getOrCreateState: async () => ({ path: `/mnt/${current}`, hasIndexedCatalog: () => true }),
				_webSearchKey: async () => current,
				_webSearchCheckpoint: async (key: string) => ({
					revision: 3,
					indexed: confirmedFor === key,
					confirmedForKey: confirmedFor === key,
					dirty: false,
					catalogs: confirmedFor === key ? ["a", "b"] : [],
					retry: [],
				}),
				updateIndex,
			},
		);
		// biome-ignore-end lint/style/useNamingConvention: the service's private fields

		for (const workspace of ["docs", "default", "docs"]) {
			current = workspace;
			expect(await service.searchableWebCatalogs()).toBeUndefined();
		}
		expect(updateIndex).toHaveBeenCalledTimes(3);
	});

	test("are recovered again on the next search when the recovery failed", async () => {
		const updateIndex = jest.fn(async () => {}).mockRejectedValueOnce(new Error("worker gone"));
		const { service } = webService([{ revision: 3, indexed: false, dirty: true, catalogs: [] }], {}, updateIndex);

		await expect(service.searchableWebCatalogs()).rejects.toThrow("worker gone");
		await service.searchableWebCatalogs();

		expect(updateIndex).toHaveBeenCalledTimes(2);
	});

	test("are recovered once more when a write lands during the pass", async () => {
		const { service, updateIndex } = webService([
			{ revision: 3, indexed: false, dirty: true, catalogs: [] },
			{ revision: 4, indexed: false, dirty: true, catalogs: [] },
			{ revision: 4, indexed: true, dirty: false, catalogs: ["a", "b"] },
		]);

		expect(await service.searchableWebCatalogs()).toBeUndefined();
		expect(updateIndex).toHaveBeenCalledTimes(2);
	});

	test("are all of them while a catalog read in part is read again behind the search", async () => {
		const { service, updateIndex } = webService([
			{ revision: 3, indexed: true, dirty: false, catalogs: ["a", "b"], retry: ["b"] },
		]);

		expect(await service.searchableWebCatalogs()).toBeUndefined();
		await flush();
		expect(updateIndex).toHaveBeenCalledTimes(1);
		await service.searchableWebCatalogs();
		expect(updateIndex).toHaveBeenCalledTimes(1);
	});

	test("are answered from trees read again when another tab recovered writes this one never heard of", async () => {
		const { service, refreshCatalog, recoverCatalogEntries } = webService(
			[{ revision: 5, indexed: true, dirty: false, catalogs: ["a", "b"] }],
			{ a: { revision: 4 }, b: { revision: 5 } },
		);

		await service.searchableWebCatalogs();
		await service.searchableWebCatalogs();

		expect(recoverCatalogEntries).toHaveBeenCalledTimes(1);
		expect(refreshCatalog).toHaveBeenCalledTimes(1);
		expect(refreshCatalog).toHaveBeenCalledWith("a");
	});
});

describe("A pass over a catalog", () => {
	const complete = (service: ModulithService, name: string): boolean =>
		Reflect.get(ModulithService.prototype, "_passComplete").call(
			service,
			{ path: "/mnt/docs" },
			Reflect.get(service, "_options").wm.current(),
			name,
		);

	test("is read again later when some article of it could not be read", () => {
		const { service } = webService([], { a: {}, b: {} });
		Reflect.get(service, "_incompletePasses").add("/mnt/docs\na");

		expect(complete(service, "a")).toBe(false);
		expect(complete(service, "b")).toBe(true);
	});

	test("is read again later when its tree was scanned without some files", () => {
		const { service } = webService([], { a: { complete: false } });

		expect(complete(service, "a")).toBe(false);
	});
});
