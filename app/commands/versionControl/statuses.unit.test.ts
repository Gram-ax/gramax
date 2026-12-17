import Path from "@core/FileProvider/Path/Path";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import { GitVersion } from "@ext/git/core/model/GitVersion";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import status from "./statuses";

// Git's well-known empty tree, spelled out here on purpose: the command has to keep sending
// exactly this oid, not whatever constant it happens to hold.
const EMPTY_TREE_OID = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

const setup = (parent: GitVersion, files: { path: Path; status: FileStatus }[] = []) => {
	const diff = jest.fn().mockResolvedValue({ files });
	const catalog = {
		basePath: new Path("my-catalog"),
		repo: { gvc: { getParentCommitHash: jest.fn().mockResolvedValue(parent), diff } },
	};
	const workspace = { getContextlessCatalog: jest.fn().mockResolvedValue(catalog) };
	Reflect.set(status, "_app", { wm: { current: () => workspace } });
	return diff;
};

describe("versionControl/statuses command", () => {
	const ctx = {} as never;

	it("diffs a root commit against the empty tree, so its files read as added", async () => {
		// `get_parent` returns null for a root commit, and so does `getParentCommitHash`.
		// Sending `old: null` into the diff rustCall made the Rust serde
		// reject it ("invalid type: null, expected a string") and crashed the command
		// (Bugsnag 6a1ef3bb, impact 44.6). The empty tree is the parent a root commit lacks.
		const diff = setup(null, [{ path: new Path("docs/readme.md"), status: FileStatus.new }]);

		const result = await status.do({ ctx, catalogName: "my-catalog", commitOid: "rootcommit" });

		expect(diff).toHaveBeenCalledWith({
			compare: { type: "tree", new: "rootcommit", old: EMPTY_TREE_OID },
			renames: true,
			// The empty tree has no merge base with the commit — asking for one would throw.
			useMergeBase: false,
		});
		expect(result).toEqual([{ path: "my-catalog/docs/readme.md", status: FileStatus.new }]);
	});

	it("diffs a commit with a parent against that parent", async () => {
		const diff = setup(new GitVersion("parentcommit"), [
			{ path: new Path("docs/readme.md"), status: FileStatus.modified },
		]);

		const result = await status.do({ ctx, catalogName: "my-catalog", commitOid: "childcommit" });

		expect(diff).toHaveBeenCalledWith({
			compare: { type: "tree", new: "childcommit", old: "parentcommit" },
			renames: true,
			useMergeBase: true,
		});
		expect(result).toEqual([{ path: "my-catalog/docs/readme.md", status: FileStatus.modified }]);
	});

	it("returns article conflict as the git status", async () => {
		const getChanges = jest.fn().mockResolvedValue([
			{ path: new Path("article.md"), status: FileStatus.conflict },
			{ path: new Path("clean.md"), status: FileStatus.modified },
		]);
		const catalog = {
			name: "my-catalog",
			basePath: new Path("my-catalog"),
			repo: {
				gvc: { add: jest.fn(), getChanges },
			},
		};
		const workspace = { getContextlessCatalog: jest.fn().mockResolvedValue(catalog) };
		Reflect.set(status, "_app", {
			wm: { current: () => workspace },
		});

		const result = await status.do({ ctx, catalogName: "my-catalog" });

		expect(getChanges).toHaveBeenCalledWith("index");
		expect(result).toEqual([
			{ path: "my-catalog/article.md", status: FileStatus.conflict },
			{ path: "my-catalog/clean.md", status: FileStatus.modified },
		]);
	});

	// A record outlives its file when the article is deleted or moved, and the left navigation reads
	// these statuses: a conflict reported for a file that is not there marks the catalog with
	// nothing to open.
	it("reports no conflict for a tracked record whose file is gone", async () => {
		const present = new Set(["my-catalog/here.md"]);
		const catalog = {
			basePath: new Path("my-catalog"),
			repo: {
				conflictManifest: {
					read: async () => ({
						files: {
							"gone.md": { path: "gone.md", properties: [] },
							"here.md": { path: "here.md", properties: [] },
						},
					}),
				},
				fileProvider: {
					exists: async (path: Path) => present.has(path.value),
					read: async () => "<<<<<<< HEAD\nmine\n=======\ntheirs\n>>>>>>> main",
				},
				gvc: { add: jest.fn(), getChanges: jest.fn().mockResolvedValue([]) },
				path: new Path("my-catalog"),
			},
		};
		const workspace = { getContextlessCatalog: jest.fn().mockResolvedValue(catalog) };
		Reflect.set(status, "_app", { wm: { current: () => workspace } });

		await expect(status.do({ ctx, catalogName: "my-catalog" })).resolves.toEqual([
			{ path: "my-catalog/here.md", status: FileStatus.conflict },
		]);
	});

	describe("changes of the index", () => {
		const setupIndex = (getChanges: jest.Mock) => {
			const catalog = { basePath: new Path("my-catalog"), repo: { gvc: { add: jest.fn(), getChanges } } };
			const workspace = { getContextlessCatalog: jest.fn().mockResolvedValue(catalog) };
			Reflect.set(status, "_app", { wm: { current: () => workspace } });
		};

		const gitError = (errorCode: GitErrorCode) => Object.assign(new Error("git"), { props: { errorCode } });

		it("asks no status of a bare clone, as DocPortal keeps them: they have no working tree", async () => {
			// libgit2 answers a status on a bare repository with "This operation is not allowed against bare
			// repositories", and the branch panel asks for the local changes before it switches the branch.
			const getChanges = jest.fn();
			const add = jest.fn();
			const catalog = { basePath: new Path("my-catalog"), repo: { isBare: true, gvc: { add, getChanges } } };
			const workspace = { getContextlessCatalog: jest.fn().mockResolvedValue(catalog) };
			Reflect.set(status, "_app", { wm: { current: () => workspace } });

			await expect(status.do({ ctx, catalogName: "my-catalog" })).resolves.toEqual([]);
			expect(add).not.toHaveBeenCalled();
			expect(getChanges).not.toHaveBeenCalled();
		});

		it("reports no changes when the repository vanishes under the read, as a reload of the folder does", async () => {
			// The workspace tools reload deletes the folder and clones it again; the status the UI asks for
			// right after the command lands in between, and its error would open the "Repository not found" dialog.
			setupIndex(jest.fn().mockRejectedValue(gitError(GitErrorCode.LocalRepositoryNotFoundError)));

			await expect(status.do({ ctx, catalogName: "my-catalog" })).resolves.toEqual([]);
		});

		it("reports no changes when the vanished repository is the cause of the error", async () => {
			const wrapped = Object.assign(new Error("wrapped"), {
				cause: gitError(GitErrorCode.LocalRepositoryNotFoundError),
			});
			setupIndex(jest.fn().mockRejectedValue(wrapped));

			await expect(status.do({ ctx, catalogName: "my-catalog" })).resolves.toEqual([]);
		});

		it("still throws any other failure", async () => {
			setupIndex(jest.fn().mockRejectedValue(gitError(GitErrorCode.HealthcheckFailed)));

			await expect(status.do({ ctx, catalogName: "my-catalog" })).rejects.toMatchObject({
				props: { errorCode: GitErrorCode.HealthcheckFailed },
			});
		});
	});
});

// Nothing restages a file the app did not write: in the web build there is no watcher, and the
// command does not stage either. A conflict the manifest still tracks has to be reported from the
// file itself, or the article loses its mark the moment git stops listing the path.
describe("a conflict git no longer lists", () => {
	const mount = (files: Record<string, unknown>, read: (path: string) => string) => {
		const catalog = {
			basePath: new Path("my-catalog"),
			name: "my-catalog",
			repo: {
				conflictManifest: { read: jest.fn().mockResolvedValue({ files }) },
				fileProvider: {
					exists: jest.fn(async () => true),
					read: jest.fn(async (path: Path) => read(path.value)),
				},
				gvc: { add: jest.fn(), getChanges: jest.fn().mockResolvedValue([]) },
				path: new Path("my-catalog"),
			},
		};
		const workspace = { getContextlessCatalog: jest.fn().mockResolvedValue(catalog) };
		Reflect.set(status, "_app", { wm: { current: () => workspace } });
	};

	const record = (path: string) => ({ path, properties: [], unresolvedCount: 0 });

	it("reports the file the markers are back in", async () => {
		mount({ "body.md": record("body.md") }, () => "<<<<<<< mine\na\n=======\nb\n>>>>>>> theirs\n");

		await expect(status.do({ ctx: {} as never, catalogName: "my-catalog" })).resolves.toEqual([
			{ path: "my-catalog/body.md", status: FileStatus.conflict },
		]);
	});

	it("says nothing about a file that matches the repository again", async () => {
		mount({ "body.md": record("body.md") }, () => "plain text\n");

		await expect(status.do({ ctx: {} as never, catalogName: "my-catalog" })).resolves.toEqual([]);
	});
});

// A let-go article stays on disk, struck through, until publication; git lists nothing for it once
// the decision staged it, and calling it a conflict kept it marked after "keep mine everywhere".
test("does not mark an article that was let go", async () => {
	const side = { oid: "oid", path: "gone.md" };
	const catalog = {
		basePath: new Path("my-catalog"),
		name: "my-catalog",
		path: new Path(""),
		repo: {
			conflictManifest: {
				read: async () => ({
					files: {
						"gone.md": {
							base: side,
							deleteOnFinish: true,
							incoming: side,
							mineFallback: null,
							path: "gone.md",
							properties: [],
							unresolvedCount: 0,
						},
					},
				}),
			},
			fileProvider: { exists: async () => true, read: async () => "---\ntitle: Gone\n---\n\nBody.\n" },
			gvc: { add: jest.fn(), getChanges: jest.fn().mockResolvedValue([]) },
			path: { join: (path: Path) => path },
		},
	};
	Reflect.set(status, "_app", { wm: { current: () => ({ getContextlessCatalog: async () => catalog }) } });

	await expect(status.do({ ctx: {} as never, catalogName: "my-catalog" })).resolves.toEqual([]);
});

describe("state.json conflicts and staging flush", () => {
	const ctx = {} as never;

	it("flushes git staging before staging and reading changes", async () => {
		const order: string[] = [];
		const catalog = {
			basePath: new Path("my-catalog"),
			repo: {
				flushGitStaging: jest.fn(async () => {
					order.push("flush");
				}),
				gvc: {
					add: jest.fn(async () => {
						order.push("add");
					}),
					getChanges: jest.fn(async () => {
						order.push("getChanges");
						return [];
					}),
				},
			},
		};
		Reflect.set(status, "_app", { wm: { current: () => ({ getContextlessCatalog: async () => catalog }) } });

		await status.do({ ctx, catalogName: "my-catalog" });

		expect(order[0]).toBe("flush");
		expect(order.at(-1)).toBe("getChanges");
	});

	it("marks listed and unlisted state.json conflicts even when a tracked record has no markers", async () => {
		const catalog = {
			basePath: new Path("my-catalog"),
			repo: {
				conflictManifest: {
					read: async () => ({
						files: {
							"fallback.md": { path: "fallback.md", properties: [], unresolvedCount: 0 },
							"marked.md": { path: "marked.md", properties: [], unresolvedCount: 1 },
							"let-go.md": {
								deleteOnFinish: true,
								path: "let-go.md",
								properties: [],
								unresolvedCount: 0,
							},
						},
						operations: {},
					}),
				},
				fileProvider: {
					exists: async () => true,
					read: async (path: Path) =>
						path.value.endsWith("marked.md") ? "<<<<<<< mine\na\n=======\nb\n>>>>>>> theirs\n" : "plain\n",
				},
				getState: async () => ({
					inner: {
						value: "stashConflict",
						data: {
							conflictFiles: [
								{ path: "listed.md", status: "bothModified" },
								{ path: "fallback.md", status: "bothModified" },
								{ path: "marked.md", status: "bothModified" },
								{ path: "let-go.md", status: "bothModified" },
								{ path: "binary.png", status: "bothModified" },
							],
						},
					},
				}),
				gvc: {
					add: jest.fn(),
					getChanges: jest
						.fn()
						.mockResolvedValue([{ path: new Path("listed.md"), status: FileStatus.modified }]),
				},
				path: new Path("my-catalog"),
			},
		};
		Reflect.set(status, "_app", { wm: { current: () => ({ getContextlessCatalog: async () => catalog }) } });

		await expect(status.do({ ctx, catalogName: "my-catalog" })).resolves.toEqual([
			{ path: "my-catalog/listed.md", status: FileStatus.conflict },
			{ path: "my-catalog/marked.md", status: FileStatus.conflict },
			{ path: "my-catalog/fallback.md", status: FileStatus.conflict },
			{ path: "my-catalog/binary.png", status: FileStatus.conflict },
		]);
	});
});
