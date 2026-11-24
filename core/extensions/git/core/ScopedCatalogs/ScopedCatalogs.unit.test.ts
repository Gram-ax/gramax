import ApplicationCache from "@app/cache/ApplicationCache";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type FileStructure from "@core/FileStructue/FileStructure";
import type { TreeReadScope } from "@ext/git/core/GitCommands/model/GitCommandsModel";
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

// Two concurrent getScopedCatalog calls for one scope (DiffModeView mounts two wrappers for a deleted article)
// must build the scoped catalog once and hand both callers the same instance.
describe("ScopedCatalogs concurrent build", () => {
	const makeScope = (): TreeReadScope => ({ commit: "abc123" }) as TreeReadScope;

	const makeGatedFs = () => {
		const dfp = new DiskFileProvider(new Path("scoped-catalogs-test"));
		let buildCount = 0;
		let releaseBuild: () => void;
		const buildGate = new Promise<void>((resolve) => (releaseBuild = resolve));

		const fs = {
			fp: {
				rootPath: dfp.rootPath,
				default: () => dfp,
				mount: () => {},
				unmount: () => {},
			},
			// each build returns a distinct instance so a duplicate build is observable
			getCatalogByPath: async () => {
				buildCount++;
				await buildGate;
				return { id: buildCount, setRepository: () => {} } as unknown as Catalog;
			},
		} as unknown as FileStructure;

		return { fs, getBuildCount: () => buildCount, releaseBuild: () => releaseBuild() };
	};

	it("builds once and returns the same catalog for concurrent same-scope requests", async () => {
		const scopedCatalogs = new ScopedCatalogs({} as unknown as Repository, new ApplicationCache());
		const { fs, getBuildCount, releaseBuild } = makeGatedFs();
		const catalogPath = new Path("my-catalog");
		const scope = makeScope();

		const first = scopedCatalogs.getScopedCatalog(catalogPath, fs, scope);
		const second = scopedCatalogs.getScopedCatalog(catalogPath, fs, scope);
		releaseBuild();
		const [a, b] = await Promise.all([first, second]);

		expect(getBuildCount()).toBe(1);
		expect(a).toBe(b);
	});

	it("evicts the in-flight entry and stays quiet when a build rejects", async () => {
		const scopedCatalogs = new ScopedCatalogs({} as unknown as Repository, new ApplicationCache());
		const dfp = new DiskFileProvider(new Path("scoped-catalogs-test"));
		let attempts = 0;
		const fs = {
			fp: { rootPath: dfp.rootPath, default: () => dfp, mount: () => {}, unmount: () => {} },
			getCatalogByPath: async () => {
				attempts++;
				if (attempts === 1) throw new Error("missing commit");
				return { id: attempts, setRepository: () => {} } as unknown as Catalog;
			},
		} as unknown as FileStructure;

		const unhandled: unknown[] = [];
		const onUnhandled = (reason: unknown) => unhandled.push(reason);
		process.on("unhandledRejection", onUnhandled);
		try {
			await expect(scopedCatalogs.getScopedCatalog(new Path("my-catalog"), fs, makeScope())).rejects.toThrow(
				"missing commit",
			);
			// let any detached rejection surface before asserting
			await new Promise((resolve) => setTimeout(resolve, 0));
			expect(unhandled).toEqual([]);
		} finally {
			process.off("unhandledRejection", onUnhandled);
		}

		// the failed build was evicted, so the next call retries instead of replaying it
		const retried = await scopedCatalogs.getScopedCatalog(new Path("my-catalog"), fs, makeScope());
		expect(attempts).toBe(2);
		expect(retried).toBeDefined();
	});

	it("does not repopulate the cache from a build that started before invalidateCache", async () => {
		const scopedCatalogs = new ScopedCatalogs({} as unknown as Repository, new ApplicationCache());
		const { fs, releaseBuild } = makeGatedFs();
		const catalogPath = new Path("my-catalog");
		const scope = makeScope();

		const stale = scopedCatalogs.getScopedCatalog(catalogPath, fs, scope);
		scopedCatalogs.invalidateCache();
		releaseBuild();
		await stale;

		// a build for the same key after invalidation must be fresh, not the stale instance
		const { fs: freshFs, getBuildCount, releaseBuild: releaseFresh } = makeGatedFs();
		const fresh = scopedCatalogs.getScopedCatalog(catalogPath, freshFs, scope);
		releaseFresh();
		await fresh;
		expect(getBuildCount()).toBe(1);
	});

	it("keeps deduping a post-invalidation build when a pre-invalidation build settles", async () => {
		const scopedCatalogs = new ScopedCatalogs({} as unknown as Repository, new ApplicationCache());
		const { fs: staleFs, releaseBuild: releaseStale } = makeGatedFs();
		const catalogPath = new Path("my-catalog");
		const scope = makeScope();

		const stale = scopedCatalogs.getScopedCatalog(catalogPath, staleFs, scope);
		scopedCatalogs.invalidateCache();

		const { fs, getBuildCount, releaseBuild } = makeGatedFs();
		const first = scopedCatalogs.getScopedCatalog(catalogPath, fs, scope);
		releaseStale();
		await stale;

		const second = scopedCatalogs.getScopedCatalog(catalogPath, fs, scope);
		releaseBuild();
		const [a, b] = await Promise.all([first, second]);

		expect(getBuildCount()).toBe(1);
		expect(a).toBe(b);
	});
});
