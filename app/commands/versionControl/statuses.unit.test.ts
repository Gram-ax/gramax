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
