// biome-ignore-all lint/style/useNamingConvention: the test stubs a private ModulithService member

import { BuiltCatalogs } from "./BuiltCatalogs";
import { SearchCaches } from "./cache/SearchCaches";
import { ModulithService } from "./ModulithService";

const makeService = () => {
	const catalogs = new Map([
		["secret", { name: "secret", props: { hidden: true }, behavior: {} }],
		["kit", { name: "kit", props: {}, behavior: { unlisted: true } }],
		["docs", { name: "docs", props: {}, behavior: {} }],
	]);
	const workspace = {
		path: () => "/ws",
		getAllCatalogs: () => catalogs,
		getContextlessCatalog: jest.fn(async (name: string) => catalogs.get(name)),
		getFileProvider: () => ({}),
	};
	const storage = { exists: async () => false, read: async () => "", write: async () => undefined };
	const service = new ModulithService({
		localClient: {},
		wm: { current: () => workspace },
		builtCatalogs: new BuiltCatalogs(storage),
		caches: new SearchCaches(undefined),
	} as never);
	const indexed: string[] = [];
	const purged: string[] = [];
	const internals = service as never as Record<string, () => unknown>;
	jest.spyOn(internals, "_beginUpdate").mockImplementation(() => undefined);
	jest.spyOn(internals, "_endUpdate").mockImplementation(() => undefined);
	jest.spyOn(internals, "_updateBothClients").mockImplementation(async (...args: unknown[]) => {
		purged.push((args[1] as { metadata: { value: string } }).metadata.value);
	});
	jest.spyOn(
		service as never as { _actualizeCatalogImpl: () => Promise<void> },
		"_actualizeCatalogImpl",
	).mockImplementation(async (...args: unknown[]) => {
		indexed.push((args[3] as { name: string }).name);
	});
	return { service, workspace, catalogs, indexed, purged };
};

describe("Search indexing of a hidden or unlisted catalog", () => {
	test("leaves the catalog out of a full index update", async () => {
		const { service, workspace, indexed } = makeService();

		await service.updateIndex({ force: true });

		expect(indexed).toEqual(["docs"]);
		expect(workspace.getContextlessCatalog).not.toHaveBeenCalledWith("secret");
		expect(workspace.getContextlessCatalog).not.toHaveBeenCalledWith("kit");
	});

	test("does not index its articles even when asked for it by name", async () => {
		const { service, indexed } = makeService();

		await service.updateIndex({ force: true, catalogName: "secret" });
		await service.updateCatalog("secret");
		await service.updateCatalog("kit");

		expect(indexed).toEqual([]);
	});

	test("purges the articles an older index holds, once per workspace", async () => {
		const { service, purged } = makeService();

		await service.updateIndex({ force: true });
		await service.updateIndex({ force: true });

		expect(purged).toEqual(["secret", "kit"]);
	});

	test("purges the catalog when it changes or is asked for by name, once until it is indexed again", async () => {
		const { service, catalogs, indexed, purged } = makeService();

		await service.updateCatalog("secret");
		await service.updateCatalog("secret");
		await service.updateIndex({ force: true, catalogName: "kit" });
		expect(purged).toEqual(["secret", "kit"]);

		catalogs.get("secret").props.hidden = false;
		await service.updateCatalog("secret");
		catalogs.get("secret").props.hidden = true;
		await service.updateCatalog("secret");

		expect(indexed).toEqual(["secret"]);
		expect(purged).toEqual(["secret", "kit", "secret"]);
	});

	test("reads the catalogs in even when the purge fails", async () => {
		const { service, workspace } = makeService();
		const internals = service as never as Record<string, () => Promise<void>>;
		jest.spyOn(internals, "_updateBothClients").mockRejectedValue(new Error("search client is down"));

		await internals._readAllCatalogs();

		expect(workspace.getContextlessCatalog).toHaveBeenCalledWith("docs");
	});
});
