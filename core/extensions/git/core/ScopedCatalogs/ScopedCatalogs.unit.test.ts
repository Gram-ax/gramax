import ApplicationCache from "@app/cache/ApplicationCache";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type FileStructure from "@core/FileStructue/FileStructure";
import type Repository from "@ext/git/core/Repository/Repository";
import ScopedCatalogs from "./ScopedCatalogs";

const makeFs = () => {
	const dfp = new DiskFileProvider(new Path("scoped-catalogs-test"));
	let builds = 0;
	const fs = {
		fp: { rootPath: dfp.rootPath, default: () => dfp, mount: () => {}, unmount: () => {} },
		getCatalogByPath: async () => {
			builds++;
			const catalog = {
				id: builds,
				repo: null as Repository,
				setRepository: (repository: Repository) => {
					catalog.repo = repository;
				},
			};
			return catalog as unknown as Catalog;
		},
	} as unknown as FileStructure;
	return { fs, builds: () => builds };
};

const catalogPath = new Path("my-catalog");
const repo = {} as Repository;

describe("ScopedCatalogs", () => {
	it("builds a revision once for concurrent requests", async () => {
		const scopedCatalogs = new ScopedCatalogs(repo, new ApplicationCache());
		const { fs, builds } = makeFs();

		const [first, second] = await Promise.all([
			scopedCatalogs.getScopedCatalog(catalogPath, fs, { commit: "a" }),
			scopedCatalogs.getScopedCatalog(catalogPath, fs, { commit: "a" }),
		]);

		expect(builds()).toBe(1);
		expect(first).toBe(second);
	});

	it("keeps only the most recent revisions", async () => {
		const scopedCatalogs = new ScopedCatalogs(repo, new ApplicationCache({ navigation: 2, revisions: 2 }));
		const { fs, builds } = makeFs();

		for (const commit of ["a", "b", "c", "a"]) await scopedCatalogs.getScopedCatalog(catalogPath, fs, { commit });

		expect(builds()).toBe(4);
	});

	it("builds a revision again after the cache is invalidated", async () => {
		const scopedCatalogs = new ScopedCatalogs(repo, new ApplicationCache());
		const { fs, builds } = makeFs();

		await scopedCatalogs.getScopedCatalog(catalogPath, fs, { commit: "a" });
		scopedCatalogs.invalidateCache();
		await scopedCatalogs.getScopedCatalog(catalogPath, fs, { commit: "a" });

		expect(builds()).toBe(2);
	});

	it("builds a revision of its own for another repository of the same folder", async () => {
		const cache = new ApplicationCache();
		const { fs, builds } = makeFs();
		const replaced = {} as Repository;
		const current = {} as Repository;

		await new ScopedCatalogs(replaced, cache).getScopedCatalog(catalogPath, fs, { commit: "a" });
		const catalog = await new ScopedCatalogs(current, cache).getScopedCatalog(catalogPath, fs, { commit: "a" });

		expect(builds()).toBe(2);
		expect(catalog.repo).toBe(current);
	});
});
