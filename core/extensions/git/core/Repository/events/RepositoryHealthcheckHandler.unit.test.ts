import { createEventEmitter } from "@core/Event/EventEmitter";
import Path from "@core/FileProvider/Path/Path";
import CatalogEntry from "@core/FileStructue/Catalog/CatalogEntry";
import CatalogRegistry from "@core/FileStructue/Catalog/CatalogRegistry";
import YamlFileConfig from "@core/utils/YamlFileConfig";
import ArticleScopes from "@ext/articleProvider/logic/ArticleScopes";
import { healthcheckEvents } from "@ext/git/core/GitCommands/errors/HealthcheckEvents";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import { Workspace } from "@ext/workspace/Workspace";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: () => "web",
}));

const CATALOG = new Path("PreSale");

const brokenRepository = (path: Path) => {
	const repo = Object.create(BrokenRepository.prototype) as BrokenRepository;
	Object.defineProperty(repo, "path", { value: path });
	return repo;
};

type Healthcheck = () => Promise<void>;

const passes: Healthcheck = async () => undefined;

const healthyRepository = (path: Path, healthcheck: Healthcheck = passes) => ({
	path,
	gvc: { healthcheck },
});

const makeCatalog = (entry: CatalogEntry) => {
	const catalog = {
		name: entry.name,
		basePath: entry.basePath,
		props: entry.props,
		repo: null,
		events: createEventEmitter(),
		onBasePathChange: () => () => undefined,
		setRepository: (repo: unknown) => {
			catalog.repo = repo;
		},
		upgrade: (to: string) => (to === "catalog" ? catalog : null),
	};
	return catalog;
};

type LoadCatalog = (entry: CatalogEntry) => Promise<ReturnType<typeof makeCatalog>>;

const makeFs = (loadCatalog: LoadCatalog) => {
	const fs = {
		events: createEventEmitter(),
		catalogRegistry: new CatalogRegistry(),
		articleScopes: new ArticleScopes(),
		fp: { watch: jest.fn(), default: () => ({ rootPath: new Path("/ws") }) },
		getCatalogEntries: async () => [
			new CatalogEntry({
				name: CATALOG.value,
				basePath: CATALOG,
				rootCaterogyRef: { path: CATALOG.join(new Path(".doc-root.yaml")), storageId: "" },
				props: {},
				load: (entry) => loadCatalog(entry as CatalogEntry) as never,
				isReadOnly: false,
				fs: fs as never,
			}),
		],
	};
	return fs;
};

/** After the workspace is read, a git call fails its healthcheck and, as `rustcall` does, waits for the event first. */
const makeRp = (
	atInit: (path: Path) => unknown,
	{ failsAfterInit = true, healthcheck = passes }: { failsAfterInit?: boolean; healthcheck?: Healthcheck } = {},
) => {
	let isInit = true;
	return {
		getSavedClonePaths: (): Path[] => [],
		tryReviveCloneProgress: jest.fn(),
		cleanupProgressCache: jest.fn(),
		tryInitEntryCloningStatus: jest.fn(),
		getRepositoryByPath: async (path: Path, _fp: unknown, error?: Error) => {
			if (error) return brokenRepository(path).withError(error);
			if (isInit) {
				isInit = false;
				return atInit(path);
			}
			if (!failsAfterInit) return healthyRepository(path, healthcheck);
			const healthcheckError = new Error("reference 'refs/heads/master' not found");
			await healthcheckEvents.emit("healthcheck-failed", {
				repoPath: `/ws/${path.value}`,
				error: healthcheckError,
			});
			return brokenRepository(path).withError(healthcheckError);
		},
	};
};

const initWith = (
	atInit: (path: Path) => unknown,
	{
		loadCatalog = async (entry: CatalogEntry) => makeCatalog(entry),
		failsAfterInit = true,
		healthcheck = passes,
	}: { loadCatalog?: LoadCatalog; failsAfterInit?: boolean; healthcheck?: Healthcheck } = {},
) =>
	Workspace.init({
		fs: makeFs(loadCatalog) as never,
		rp: makeRp(atInit, { failsAfterInit, healthcheck }) as never,
		path: "/ws",
		config: YamlFileConfig.dummy(),
		assets: null,
		appConfig: { versioning: { enabled: false } } as never,
	});

const withinSecond = <T>(promise: Promise<T>) =>
	Promise.race([
		promise,
		new Promise<never>((_, reject) => setTimeout(() => reject(new Error("the catalog never loaded")), 1000)),
	]);

describe("A repository that fails its healthcheck", () => {
	beforeEach(() => jest.spyOn(GitStorage, "getAllCancelTokens").mockResolvedValue([]));

	test("does not keep its catalog from loading when it was broken from the start", async () => {
		const workspace = await initWith(brokenRepository);

		const catalog = await withinSecond(workspace.getContextlessCatalog(CATALOG.value));

		expect(catalog.name).toBe(CATALOG.value);
		expect(catalog.repo).toBeInstanceOf(BrokenRepository);
	});

	test("does not keep its catalog from loading when it breaks after the workspace was read", async () => {
		const workspace = await initWith(healthyRepository);

		const catalog = await withinSecond(workspace.getContextlessCatalog(CATALOG.value));

		expect(catalog.name).toBe(CATALOG.value);
		expect(catalog.repo).toBeInstanceOf(BrokenRepository);
	});

	test("is not lost when another request reports it while its catalog loads", async () => {
		let releaseLoad: () => void;
		let onLoadStarted: () => void;
		const loadStarted = new Promise<void>((resolve) => {
			onLoadStarted = resolve;
		});
		const loadCatalog = async (entry: CatalogEntry) => {
			onLoadStarted();
			await new Promise<void>((resolve) => {
				releaseLoad = resolve;
			});
			return makeCatalog(entry);
		};
		const failure = new Error("2 bad objects");
		const healthcheck = () => Promise.reject(failure);
		const workspace = await initWith((path) => healthyRepository(path, healthcheck), {
			loadCatalog,
			failsAfterInit: false,
			healthcheck,
		});

		const loading = workspace.getContextlessCatalog(CATALOG.value);
		await loadStarted;
		await withinSecond(
			healthcheckEvents.emit("healthcheck-failed", { repoPath: `/ws/${CATALOG.value}`, error: new Error() }),
		);
		releaseLoad();
		const catalog = await loading;
		await new Promise((resolve) => setTimeout(resolve, 0));

		expect(catalog.repo).toBeInstanceOf(BrokenRepository);
	});

	describe("when a git call reports it after the workspace was read", () => {
		const reported = async (healthcheck: () => Promise<void>) => {
			const workspace = await initWith((path) => healthyRepository(path, healthcheck), {
				failsAfterInit: false,
				healthcheck,
			});
			const catalog = await withinSecond(workspace.getContextlessCatalog(CATALOG.value));
			await withinSecond(
				healthcheckEvents.emit("healthcheck-failed", {
					repoPath: `/ws/${CATALOG.value}`,
					error: new Error("failed to lock file '.git/refs/stash.lock'"),
				}),
			);
			return catalog;
		};

		test("stays healthy when the healthcheck passes, as it removes the lock the call left", async () => {
			const healthcheck = jest.fn(async () => undefined);

			const catalog = await reported(healthcheck);

			expect(healthcheck).toHaveBeenCalledTimes(1);
			expect(catalog.repo).not.toBeInstanceOf(BrokenRepository);
		});

		test("is marked broken with the healthcheck's error when the healthcheck fails", async () => {
			const failure = new Error("2 bad objects");

			const catalog = await reported(() => Promise.reject(failure));

			expect(catalog.repo).toBeInstanceOf(BrokenRepository);
			expect((catalog.repo as BrokenRepository).error).toBe(failure);
		});

		test("does not start a second healthcheck from the event its own failure reports", async () => {
			const failure = new Error("2 bad objects");
			const healthcheck = jest.fn(async () => {
				await healthcheckEvents.emit("healthcheck-failed", {
					repoPath: `/ws/${CATALOG.value}`,
					error: failure,
				});
				throw failure;
			});

			const catalog = await reported(healthcheck);

			expect(healthcheck).toHaveBeenCalledTimes(1);
			expect((catalog.repo as BrokenRepository).error).toBe(failure);
		});
	});
});
