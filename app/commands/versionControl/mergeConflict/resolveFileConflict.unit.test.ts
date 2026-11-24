import Path from "@core/FileProvider/Path/Path";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import resolveFileConflict from "./resolveFileConflict";

const REPO_PATH = ".gitignore";

const setup = (side: "mine" | "incoming" = "incoming", item: unknown = null) => {
	const add = jest.fn(async () => {});
	const resolveMerge = jest.fn(async () => {});
	const stateProvider = {
		inner: {
			data: {
				conflictFiles: [
					{
						incoming: { oid: "incoming-oid", path: REPO_PATH },
						mineFallback: { oid: "mine-oid", path: REPO_PATH },
						path: REPO_PATH,
					},
				],
			},
			value: "mergeConflict",
		},
		resolveMerge,
		saveState: jest.fn(async () => {}),
	};
	const catalog = {
		customProviders: {},
		deref: {},
		findItemByItemPath: () => item,
		getItemRefPath: (path: Path) => path,
		repo: {
			conflictManifest: { readSnapshotAsBinary: async () => Buffer.from("chosen") },
			getState: async () => stateProvider,
			gvc: { add },
			path: new Path("repo"),
			storage: { getSourceName: async () => "origin" },
		},
	};
	const fp = {
		delete: jest.fn(async () => {}),
		exists: async () => true,
		write: jest.fn(async () => {}),
	};

	Reflect.set(resolveFileConflict, "_app", {
		rp: { getSourceData: () => ({}) },
		wm: { current: () => ({ getCatalog: async () => catalog, getFileProvider: () => fp }) },
	});

	return {
		add,
		fp,
		run: () => resolveFileConflict.do({ catalogName: "docs", ctx: {} as never, path: REPO_PATH, side }),
	};
};

// A plain add skips the path git holds unmerged, so the file stayed conflicted everywhere that
// reads the index — the left navigation and the publish panel both kept marking it.
test("stages the chosen side forcibly", async () => {
	const { add, run } = setup();

	await run();

	expect(add).toHaveBeenCalledWith([new Path(REPO_PATH)], true);
});

// The watcher is paused while the command runs: without a reload the open article kept serving the
// markers git left in it, though the file on disk already held the chosen side.
test("reloads the article whose file it rewrote", async () => {
	const article = { reloadFromDisk: jest.fn(async () => {}), type: ItemType.category };
	const { run } = setup("mine", article);

	await run();

	expect(article.reloadFromDisk).toHaveBeenCalledTimes(1);
});
