import Path from "@core/FileProvider/Path/Path";
import checkPublishProtectedBranch from "@ext/enterprise/utils/checkPublishProtectedBranch";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import getGitError from "@ext/git/core/GitCommands/errors/logic/getGitError";
import { PublishHealthcheckCode } from "@ext/git/core/GitPublish/PublishHealthcheck";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import checkPublishHealth from "./checkPublishHealth";

jest.mock("@ext/enterprise/utils/checkPublishProtectedBranch", () => jest.fn());

test("reports a parser-fallback repository conflict a sync left, and lets the rest be published past it", async () => {
	jest.mocked(checkPublishProtectedBranch).mockResolvedValue(undefined);
	const catalog = {
		repo: {
			getState: async () => ({ inner: { value: "stashConflict" } }),
			// Nothing the reader can resolve inside an article: the file that conflicted is not one.
			gvc: {
				getChanges: jest
					.fn()
					.mockResolvedValue([{ path: new Path(".gitignore"), status: FileStatus.conflict }]),
			},
			storage: {},
		},
	};

	await expect(checkPublishHealth({} as never, {} as never, catalog as never)).resolves.toEqual({
		canPublishAround: true,
		code: PublishHealthcheckCode.HasGitConflicts,
		conflicts: [],
	});
});

test("gets unresolved article conflict counts from native git status", async () => {
	jest.mocked(checkPublishProtectedBranch).mockResolvedValue(undefined);
	const getChanges = jest.fn().mockResolvedValue([
		{ path: new Path("article.md"), status: FileStatus.conflict, unresolvedCount: 3 },
		{ path: new Path("binary.png"), status: FileStatus.conflict },
		{ path: new Path("resolved.md"), status: FileStatus.modified },
	]);
	const catalog = {
		repo: {
			getState: async () => ({ inner: { value: "default" } }),
			gvc: {
				getChanges,
				getCurrentBranch: jest.fn().mockResolvedValue({ getData: () => ({ remoteName: null }) }),
			},
			isShouldSync: jest.fn().mockResolvedValue(false),
			storage: { getSourceName: jest.fn().mockResolvedValue("origin") },
		},
	};
	const app = { rp: { getSourceData: jest.fn().mockReturnValue({}) } };

	await expect(checkPublishHealth(app as never, {} as never, catalog as never)).resolves.toEqual({
		canPublishAround: false,
		code: PublishHealthcheckCode.HasUnresolvedArticleConflicts,
		conflicts: [{ count: 3, path: "article.md" }],
	});
	expect(getChanges).toHaveBeenCalledWith("index", false, true);
});

// A sync that leaves one file to the merge editor and takes the articles into the document keeps the
// repository in its merge state. The panel was then told only that, and the section naming the
// articles — the one thing the reader can act on without leaving the article — disappeared.
test("names the article conflicts even while the repository is still in a merge state", async () => {
	jest.mocked(checkPublishProtectedBranch).mockResolvedValue(undefined);
	const getChanges = jest.fn().mockResolvedValue([
		{ path: new Path("article.md"), status: FileStatus.conflict, unresolvedCount: 2 },
		{ path: new Path(".gitignore"), status: FileStatus.conflict },
	]);
	const catalog = {
		repo: {
			getState: async () => ({ inner: { value: "stashConflict" } }),
			gvc: { getChanges },
			storage: {},
		},
	};

	await expect(checkPublishHealth({} as never, {} as never, catalog as never)).resolves.toEqual({
		canPublishAround: true,
		code: PublishHealthcheckCode.HasUnresolvedArticleConflicts,
		conflicts: [{ count: 2, path: "article.md" }],
	});
});

// The conflict marks come from the native status, which reads the manifest and answers with nothing
// when it cannot. Publishing on that answer pushes a catalog full of markers.
test("refuses to publish while the conflict manifest says nothing this build can use", async () => {
	jest.mocked(checkPublishProtectedBranch).mockResolvedValue(undefined);
	const catalog = {
		repo: {
			conflictManifest: { read: jest.fn(async () => ({ files: {} })), unreadable: true },
			getState: async () => ({ inner: { value: "default" } }),
			gvc: { getChanges: jest.fn().mockResolvedValue([]) },
			storage: { getSourceName: jest.fn().mockResolvedValue("origin") },
		},
	};

	await expect(checkPublishHealth({} as never, {} as never, catalog as never)).resolves.toEqual({
		code: PublishHealthcheckCode.HasGitConflicts,
	});
});

const catalogWithManifest = (
	files: Record<string, unknown>,
	onDisk: string[],
	remote = { getCurrentBranch: jest.fn().mockResolvedValue({ getData: () => ({ remoteName: null }) }) },
	operations: Record<string, unknown> = {},
) => ({
	repo: {
		conflictManifest: { read: jest.fn(async () => ({ files, operations })), unreadable: false },
		fileProvider: { exists: jest.fn(async (path: Path) => onDisk.includes(path.value)) },
		getState: async () => ({ inner: { value: "default" } }),
		gvc: { getChanges: jest.fn().mockResolvedValue([]), ...remote },
		isShouldSync: jest.fn().mockResolvedValue(false),
		path: new Path(""),
		storage: { getSourceName: jest.fn().mockResolvedValue("origin") },
	},
});

const app = { rp: { getSourceData: jest.fn().mockReturnValue({}) } };

test("names the article conflicts the manifest holds even when the status lost them", async () => {
	jest.mocked(checkPublishProtectedBranch).mockResolvedValue(undefined);
	const files = { "article.md": { path: "article.md", properties: [], unresolvedCount: 2 } };

	await expect(
		checkPublishHealth(app as never, {} as never, catalogWithManifest(files, ["article.md"]) as never),
	).resolves.toEqual({
		canPublishAround: false,
		code: PublishHealthcheckCode.HasUnresolvedArticleConflicts,
		conflicts: [{ count: 2, path: "article.md" }],
	});
});

// The record outlives the article when the article is deleted or moved away. Counting it keeps the
// publish button lit over a conflict with nothing on screen to answer, and the catalog unpublishable.
test("lets the catalog publish when the article a record is about is gone", async () => {
	jest.mocked(checkPublishProtectedBranch).mockResolvedValue(undefined);
	const files = { "article.md": { path: "article.md", properties: [], unresolvedCount: 2 } };

	await expect(
		checkPublishHealth(app as never, {} as never, catalogWithManifest(files, []) as never),
	).resolves.toEqual({ code: PublishHealthcheckCode.Ok });
});

// A deletion one side made and the other did not is a dispute with no file by nature: the frozen
// sides are the whole record of it.
test("keeps counting a deletion of mine, which has no article to look for", async () => {
	jest.mocked(checkPublishProtectedBranch).mockResolvedValue(undefined);
	const side = { oid: "oid", path: "article.md" };
	const files = {
		"article.md": {
			base: side,
			incoming: side,
			mineFallback: null,
			path: "article.md",
			properties: [],
			unresolvedCount: 0,
		},
	};

	await expect(
		checkPublishHealth(app as never, {} as never, catalogWithManifest(files, []) as never),
	).resolves.toEqual({
		canPublishAround: false,
		code: PublishHealthcheckCode.HasUnresolvedArticleConflicts,
		conflicts: [{ count: 1, path: "article.md" }],
	});
});

// A sync's stash only waits to be dropped, so what the conflicts do not touch can go out past them; a
// merge has to end in its own merge commit, and a plain commit in between would skip it.
test("lets the rest be published past the conflicts of a sync, not of a merge", async () => {
	jest.mocked(checkPublishProtectedBranch).mockResolvedValue(undefined);
	const files = { "article.md": { path: "article.md", properties: [], unresolvedCount: 2 } };
	const check = (kind: "merge" | "stash") =>
		checkPublishHealth(
			app as never,
			{} as never,
			catalogWithManifest(files, ["article.md"], undefined, { op: { kind } }) as never,
		);

	await expect(check("stash")).resolves.toMatchObject({ canPublishAround: true });
	await expect(check("merge")).resolves.toMatchObject({ canPublishAround: false });
});

// What `GitCommands.hasMergeConflictsWithRemoteBranch` rethrows when libgit2's `merge_base`
// (`crates/git/src/actions/merge.rs`) finds no common commit: class Merge (22), code NotFound (-3).
const noMergeBase = () =>
	getGitError(
		new LibGit2Error("git (hasMergeConflicts, 1, 22, 3)", "no merge base found", 1, 22, 3, "hasMergeConflicts", {
			repoPath: "/mnt/main/catalog",
			branch: "master",
		}),
		{ repositoryPath: "/mnt/main/catalog" },
	);

const catalogWith = (hasMergeConflictsWithRemoteBranch: jest.Mock) =>
	({
		repo: {
			// `getState` and `getChanges` are what develop's check reads first; this keeps the mock whole across the release merge.
			getState: async () => ({ inner: { value: "default" } }),
			storage: { getSourceName: jest.fn().mockResolvedValue("gitlab.example") },
			isShouldSync: jest.fn().mockResolvedValue(true),
			gvc: {
				getChanges: jest.fn().mockResolvedValue([]),
				getCurrentBranch: jest.fn().mockResolvedValue({ getData: () => ({ remoteName: "master" }) }),
				hasMergeConflictsWithRemoteBranch,
			},
		},
	}) as never;

const remoteApp = { rp: { getSourceData: jest.fn().mockReturnValue({ raw: {} }) } } as never;

test("a branch with no merge base against its remote does not fail the publish check", async () => {
	const catalog = catalogWith(jest.fn().mockRejectedValue(noMergeBase()));

	await expect(checkPublishHealth(remoteApp, {} as never, catalog)).resolves.toEqual({
		code: PublishHealthcheckCode.Ok,
	});
});

test("conflicts with the remote branch are still reported", async () => {
	const catalog = catalogWith(jest.fn().mockResolvedValue(["article.md"]));

	await expect(checkPublishHealth(remoteApp, {} as never, catalog)).resolves.toEqual({
		code: PublishHealthcheckCode.HasGitConflicts,
	});
});

test("an error that is not git's still fails the check", async () => {
	const catalog = catalogWith(jest.fn().mockRejectedValue(new TypeError("broken")));

	await expect(checkPublishHealth(remoteApp, {} as never, catalog)).rejects.toThrow("broken");
});

test("another libgit2 failure with no error code still fails the check", async () => {
	const unknown = getGitError(
		new LibGit2Error("git (hasMergeConflicts, 1, 3, 1)", "object not found", 1, 3, 1, "hasMergeConflicts"),
		{ repositoryPath: "/mnt/main/catalog" },
	);
	const catalog = catalogWith(jest.fn().mockRejectedValue(unknown));

	await expect(checkPublishHealth(remoteApp, {} as never, catalog)).rejects.toThrow("object not found");
});

// On a protected branch the panel offers a new branch instead of publishing, and creating one fails
// while a conflict is open: the reader saw "no changes" and a button that could not work.
test("reports the open conflicts before the protected branch", async () => {
	jest.mocked(checkPublishProtectedBranch).mockResolvedValue({ code: PublishHealthcheckCode.ProtectedBranch });
	const files = { "article.md": { path: "article.md", properties: [], unresolvedCount: 1 } };

	await expect(
		checkPublishHealth(app as never, {} as never, catalogWithManifest(files, ["article.md"]) as never),
	).resolves.toMatchObject({ code: PublishHealthcheckCode.HasUnresolvedArticleConflicts });
});

test("includes file conflicts from repository state inside conflicts", async () => {
	jest.mocked(checkPublishProtectedBranch).mockResolvedValue(undefined);
	const state = {
		inner: {
			value: "stashConflict",
			data: { conflictFiles: [{ path: "fallback.md", status: "bothModified" }] },
		},
	};
	const gitOnlyCatalog = {
		repo: {
			getState: async () => state,
			gvc: { getChanges: jest.fn().mockResolvedValue([]) },
			storage: {},
		},
	};
	await expect(checkPublishHealth({} as never, {} as never, gitOnlyCatalog as never)).resolves.toEqual({
		canPublishAround: true,
		code: PublishHealthcheckCode.HasGitConflicts,
		conflicts: [{ count: 1, kind: "file", path: "fallback.md" }],
	});

	const mixedCatalog = {
		repo: {
			getState: async () => state,
			gvc: {
				getChanges: jest
					.fn()
					.mockResolvedValue([
						{ path: new Path("article.md"), status: FileStatus.conflict, unresolvedCount: 1 },
					]),
			},
			storage: {},
		},
	};
	await expect(checkPublishHealth({} as never, {} as never, mixedCatalog as never)).resolves.toEqual({
		canPublishAround: true,
		code: PublishHealthcheckCode.HasUnresolvedArticleConflicts,
		conflicts: [
			{ count: 1, path: "article.md" },
			{ count: 1, kind: "file", path: "fallback.md" },
		],
	});
});
