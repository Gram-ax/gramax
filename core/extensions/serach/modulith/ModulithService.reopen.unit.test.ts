// biome-ignore-all lint/style/useNamingConvention: the test stubs a private ModulithService member

import { BuiltCatalogs } from "./BuiltCatalogs";
import { SearchCaches } from "./cache/SearchCaches";
import { ModulithService } from "./ModulithService";

const makeService = () => {
	const catalogs = new Map([["docs", { name: "docs", props: {}, behavior: {} }]]);
	const workspace = {
		path: () => "/ws",
		getAllCatalogs: () => catalogs,
		getContextlessCatalog: async (name: string) => catalogs.get(name),
		getFileProvider: () => ({}),
	};
	const storage = { exists: async () => false, read: async () => "", write: async () => undefined };
	let reopened: () => void = () => {};
	const service = new ModulithService({
		wm: { current: () => workspace },
		builtCatalogs: new BuiltCatalogs(storage),
		caches: new SearchCaches(undefined),
		localClient: { onIndexReopened: (listener: () => void) => (reopened = listener) },
	} as never);
	const indexed: string[] = [];
	jest.spyOn(
		service as never as { _actualizeCatalogImpl: () => Promise<void> },
		"_actualizeCatalogImpl",
	).mockImplementation(async (...args: unknown[]) => {
		indexed.push((args[3] as { name: string }).name);
	});
	return { service, indexed, reopen: () => reopened() };
};

describe("A search index taken over from a closed window", () => {
	test("is checked again on the next pass, since what that window had not committed is not in it", async () => {
		const { service, indexed, reopen } = makeService();
		await service.updateIndex({});
		await service.updateIndex({});
		expect(indexed).toEqual(["docs"]);

		reopen();
		await service.updateIndex({});

		expect(indexed).toEqual(["docs", "docs"]);
	});
});
