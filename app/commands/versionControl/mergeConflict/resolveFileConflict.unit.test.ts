import Path from "@core/FileProvider/Path/Path";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import resolveFileConflict from "./resolveFileConflict";

const REPO_PATH = ".gitignore";

const setup = (
	side: "mine" | "incoming" = "incoming",
	item: unknown = null,
	overrides: {
		snapshot?: Buffer | undefined;
		incoming?: { oid: string; path: string } | null;
		mineFallback?: { oid: string; path: string } | null;
		exists?: boolean;
	} = {},
) => {
	const add = jest.fn(async () => {});
	const resolveMerge = jest.fn(async () => {});
	const stateProvider = {
		inner: {
			data: {
				conflictFiles: [
					{
						incoming:
							"incoming" in overrides ? overrides.incoming : { oid: "incoming-oid", path: REPO_PATH },
						mineFallback:
							"mineFallback" in overrides ? overrides.mineFallback : { oid: "mine-oid", path: REPO_PATH },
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
			conflictManifest: {
				readSnapshotAsBinary: async () =>
					"snapshot" in overrides ? overrides.snapshot : Buffer.from("chosen"),
			},
			getState: async () => stateProvider,
			gvc: { add },
			path: new Path("repo"),
			storage: { getSourceName: async () => "origin" },
		},
	};
	const fp = {
		delete: jest.fn(async () => {}),
		exists: async () => overrides.exists ?? true,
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

test("rejects without writing or staging when the frozen snapshot is unavailable", async () => {
	const { add, fp, run } = setup("incoming", null, { snapshot: undefined });

	await expect(run()).rejects.toThrow(`Cannot resolve conflict for ${REPO_PATH}: frozen snapshot unavailable`);
	expect(fp.write).not.toHaveBeenCalled();
	expect(add).not.toHaveBeenCalled();
});

test("deletes the file and skips reload when the chosen side is absent", async () => {
	const article = { reloadFromDisk: jest.fn(async () => {}), type: ItemType.article };
	const { add, fp, run } = setup("incoming", article, { incoming: null });

	await run();

	expect(fp.delete).toHaveBeenCalledWith(new Path("repo").join(new Path(REPO_PATH)));
	expect(fp.write).not.toHaveBeenCalled();
	expect(article.reloadFromDisk).not.toHaveBeenCalled();
	expect(add).toHaveBeenCalledWith([new Path(REPO_PATH)], true);
});

test("writes dereferenced LFS object bytes when frozen snapshot is a pointer", async () => {
	const oid = "b".repeat(64);
	const pointer = Buffer.from(`version https://git-lfs.github.com/spec/v1\noid sha256:${oid}\nsize 9\n`);
	const realBytes = Buffer.from("real-webp");
	const lfsPath = `repo/.git/lfs/objects/${oid.slice(0, 2)}/${oid.slice(2, 4)}/${oid}`;
	const write = jest.fn(async () => {});
	const stateProvider = {
		inner: {
			data: {
				conflictFiles: [
					{
						incoming: { oid: "inc-oid", path: "img.webp" },
						mineFallback: { oid: "mine-oid", path: "img.webp" },
						path: "img.webp",
					},
				],
			},
			value: "stashConflict",
		},
		resolveMerge: jest.fn(async () => {}),
		saveState: jest.fn(async () => {}),
	};
	const catalog = {
		customProviders: {},
		deref: {},
		findItemByItemPath: () => null,
		getItemRefPath: (path: Path) => path,
		repo: {
			conflictManifest: { readSnapshotAsBinary: async () => pointer },
			getState: async () => stateProvider,
			gvc: { add: jest.fn(async () => {}) },
			path: new Path("repo"),
			storage: { getSourceName: async () => "origin" },
		},
	};
	const fp = {
		delete: jest.fn(async () => {}),
		exists: async () => true,
		readAsBinary: jest.fn(async (file: Path) => {
			if (file.value === lfsPath) return realBytes;
			throw Object.assign(new Error("not found"), { code: "NotFound" });
		}),
		write,
	};

	Reflect.set(resolveFileConflict, "_app", {
		rp: { getSourceData: () => ({}) },
		wm: { current: () => ({ getCatalog: async () => catalog, getFileProvider: () => fp }) },
	});

	await resolveFileConflict.do({ catalogName: "docs", ctx: {} as never, path: "img.webp", side: "incoming" });

	expect(write).toHaveBeenCalledWith(new Path("repo/img.webp"), realBytes);
});

test("pulls missing LFS object for incoming commit scope before writing", async () => {
	const oid = "c".repeat(64);
	const pointer = Buffer.from(`version https://git-lfs.github.com/spec/v1\noid sha256:${oid}\nsize 9\n`);
	const realBytes = Buffer.from("pulled-webp");
	const lfsPath = `repo/.git/lfs/objects/${oid.slice(0, 2)}/${oid.slice(2, 4)}/${oid}`;
	const write = jest.fn(async () => {});
	const add = jest.fn(async () => {});
	let pulled = false;
	const pullLfsObjects = jest.fn(async () => {
		pulled = true;
	});
	const stateProvider = {
		inner: {
			data: {
				conflictFiles: [
					{
						incoming: { oid: "inc-oid", path: "img.webp" },
						incomingCommit: { authorEmail: "a@b.c", authorName: "A", oid: "inc-commit", timestamp: 1 },
						mineFallback: { oid: "mine-oid", path: "img.webp" },
						path: "img.webp",
					},
				],
				stashHash: "stash-oid",
			},
			value: "stashConflict",
		},
		resolveMerge: jest.fn(async () => {}),
		saveState: jest.fn(async () => {}),
	};
	const catalog = {
		customProviders: {},
		deref: {},
		findItemByItemPath: () => null,
		getItemRefPath: (path: Path) => path,
		repo: {
			conflictManifest: { readSnapshotAsBinary: async () => pointer },
			getState: async () => stateProvider,
			gvc: { add, pullLfsObjects },
			path: new Path("repo"),
			storage: { getSourceName: async () => "origin" },
		},
	};
	const fp = {
		delete: jest.fn(async () => {}),
		exists: async () => true,
		readAsBinary: jest.fn(async (file: Path) => {
			if (pulled && file.value === lfsPath) return realBytes;
			throw Object.assign(new Error("not found"), { code: "NotFound" });
		}),
		write,
	};

	Reflect.set(resolveFileConflict, "_app", {
		rp: { getSourceData: () => ({ sourceType: "Git" }) },
		wm: { current: () => ({ getCatalog: async () => catalog, getFileProvider: () => fp }) },
	});

	await resolveFileConflict.do({ catalogName: "docs", ctx: {} as never, path: "img.webp", side: "incoming" });

	expect(pullLfsObjects).toHaveBeenCalledWith({ sourceType: "Git" }, [new Path("img.webp")], false, {
		commit: "inc-commit",
	});
	expect(write).toHaveBeenCalledWith(new Path("repo/img.webp"), realBytes);
	expect(add).toHaveBeenCalledWith([new Path("img.webp")], true);
});

test("throws DefaultError and never writes raw LFS pointer when object remains unavailable", async () => {
	const oid = "d".repeat(64);
	const pointer = Buffer.from(`version https://git-lfs.github.com/spec/v1\noid sha256:${oid}\nsize 9\n`);
	const write = jest.fn(async () => {});
	const add = jest.fn(async () => {});
	const pullLfsObjects = jest.fn(async () => undefined);
	const stateProvider = {
		inner: {
			data: {
				conflictFiles: [
					{
						incoming: { oid: "inc-oid", path: "img.webp" },
						incomingCommit: { authorEmail: "a@b.c", authorName: "A", oid: "inc-commit", timestamp: 1 },
						mineFallback: { oid: "mine-oid", path: "img.webp" },
						path: "img.webp",
					},
				],
				stashHash: "stash-oid",
			},
			value: "stashConflict",
		},
		resolveMerge: jest.fn(async () => {}),
		saveState: jest.fn(async () => {}),
	};
	const catalog = {
		customProviders: {},
		deref: {},
		findItemByItemPath: () => null,
		getItemRefPath: (path: Path) => path,
		repo: {
			conflictManifest: { readSnapshotAsBinary: async () => pointer },
			getState: async () => stateProvider,
			gvc: { add, pullLfsObjects },
			path: new Path("repo"),
			storage: { getSourceName: async () => "origin" },
		},
	};
	const fp = {
		delete: jest.fn(async () => {}),
		exists: async () => true,
		readAsBinary: jest.fn(async () => {
			throw Object.assign(new Error("not found"), { code: "NotFound" });
		}),
		write,
	};

	Reflect.set(resolveFileConflict, "_app", {
		rp: { getSourceData: () => ({ sourceType: "Git" }) },
		wm: { current: () => ({ getCatalog: async () => catalog, getFileProvider: () => fp }) },
	});

	let caught: unknown;
	try {
		await resolveFileConflict.do({ catalogName: "docs", ctx: {} as never, path: "img.webp", side: "incoming" });
	} catch (error) {
		caught = error;
	}

	expect(caught).toBeInstanceOf(Error);
	expect((caught as { props?: { messageTemplate?: { key: string } } }).props?.messageTemplate).toEqual({
		key: "diff.conflict.lfs-unavailable",
	});
	expect(write).not.toHaveBeenCalled();
	expect(add).not.toHaveBeenCalled();
});
