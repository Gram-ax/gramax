import { createEventEmitter, type UnsubscribeToken } from "@core/Event/EventEmitter";
import Path from "@core/FileProvider/Path/Path";
import CatalogEntry from "@core/FileStructue/Catalog/CatalogEntry";
import CatalogRegistry from "@core/FileStructue/Catalog/CatalogRegistry";
import YamlFileConfig from "@core/utils/YamlFileConfig";
import ArticleScopes from "@ext/articleProvider/logic/ArticleScopes";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import { Workspace } from "@ext/workspace/Workspace";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: () => "web",
}));

const FOLDER = new Path(".tools/kb");

const makeFs = () => {
	const fs = {
		events: createEventEmitter(),
		catalogRegistry: new CatalogRegistry(),
		articleScopes: new ArticleScopes(),
		fp: { watch: jest.fn(), default: () => ({ rootPath: new Path("/ws") }) },
		getCatalogEntries: async () => [],
		getCatalogEntryByPath: async (path: Path) =>
			new CatalogEntry({
				name: fs.catalogRegistry.resolve(path)?.name ?? path.nameWithExtension,
				basePath: path,
				rootCaterogyRef: { path: path.join(new Path(".doc-root.yaml")), storageId: "" },
				props: {},
				load: async () => null,
				isReadOnly: false,
				fs: fs as never,
			}),
	};
	return fs;
};

const makeRp = (savedClones: Path[]) => ({
	getSavedClonePaths: () => savedClones,
	tryReviveCloneProgress: (_: unknown, path: Path, props: { isCloning?: boolean }) => {
		if (savedClones.some((saved) => saved.compare(path))) props.isCloning = true;
	},
	cleanupProgressCache: jest.fn(),
	getRepositoryByPath: async () => ({}),
	tryInitEntryCloningStatus: jest.fn(),
});

/** Registers after a pause, as a registrant that reads its configuration first does. */
const slowRegistrant = (workspace: Workspace) => ({
	mount: () =>
		workspace.events.on("on-entries-read", async ({ mutableEntries }) => {
			await new Promise((resolve) => setTimeout(resolve, 20));
			await workspace.registerCatalog(mutableEntries, { path: FOLDER, name: "knowledge" });
		}),
});

const initWith = (savedClones: Path[], watchers: ((workspace: Workspace) => { mount: () => void })[] = []) =>
	Workspace.init({
		fs: makeFs() as never,
		rp: makeRp(savedClones) as never,
		path: "/ws",
		config: YamlFileConfig.dummy(),
		assets: null,
		appConfig: { versioning: { enabled: false } } as never,
		onInit: (ws) => [slowRegistrant(ws), ...watchers.map((watcher) => watcher(ws))],
	});

describe("Reading the catalogs of a workspace", () => {
	beforeEach(() => jest.spyOn(GitStorage, "getAllCancelTokens").mockResolvedValue([]));

	test("revives a clone of a registered catalog after the catalog is registered", async () => {
		const workspace = await initWith([FOLDER]);

		const entries = Array.from(workspace.getAllCatalogs().values());
		expect(entries.map((e) => [e.name, e.basePath.value, e.props.isCloning])).toEqual([
			["knowledge", ".tools/kb", true],
		]);
	});

	test("brings no old clone back under the name of a registered catalog", async () => {
		const workspace = await initWith([FOLDER, new Path("Knowledge")]);

		const entries = Array.from(workspace.getAllCatalogs().values());
		expect(entries.map((e) => [e.name, e.basePath.value])).toEqual([["knowledge", ".tools/kb"]]);
	});

	test("tells its handlers once every catalog is in it with its repository", async () => {
		const seen: unknown[] = [];
		const tokens: UnsubscribeToken[] = [];
		const watcher = (workspace: Workspace) => ({
			mount: () => {
				tokens.push(
					workspace.events.on("initialized", () => {
						seen.push(
							...Array.from(workspace.getAllCatalogs().values(), (entry) => [entry.name, entry.repo]),
						);
					}),
				);
			},
		});

		await initWith([], [watcher]);

		expect(seen).toEqual([["knowledge", {}]]);
	});
});
