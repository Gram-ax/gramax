import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import describeError from "@ext/errorHandlers/client/logic/describeError";
import type DefaultError from "@ext/errorHandlers/logic/DefaultError";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import GitCommands from "@ext/git/core/GitCommands/GitCommands";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import t from "@ext/localization/locale/translate";

let mockCountFailure: Error | null = null;
let mockMergeFailure: Error | null = null;
let mockHasMergeConflictsFailure: Error | null = null;

jest.mock("@ext/git/core/GitCommands/LibGit2Commands", () =>
	jest.fn().mockImplementation(() => ({
		countChangedFiles: () =>
			mockCountFailure
				? Promise.reject(mockCountFailure)
				: Promise.resolve({ pull: 0, push: 0, changed: 0, hasChanges: false }),
		fetch: () => Promise.resolve(),
		getCurrentBranch: () => Promise.resolve({ getData: () => ({ name: "master", remoteName: "master" }) }),
		hasMergeConflicts: () =>
			mockHasMergeConflictsFailure ? Promise.reject(mockHasMergeConflictsFailure) : Promise.resolve([]),
		merge: () => (mockMergeFailure ? Promise.reject(mockMergeFailure) : Promise.resolve([])),
	})),
);

const overTheWire = (error: GitError): DefaultError =>
	JSON.parse(
		JSON.stringify({
			message: error.message,
			cause: { name: error.cause?.name, message: error.cause?.message, stack: error.cause?.stack },
			props: error.props,
			title: error.title,
			type: error.type,
		}),
	);

const noMergeBaseCountError = () =>
	new LibGit2Error("git (count_changed_files, 1, 22, 3)", "no merge base found", 1, 22, 3, "count_changed_files", {
		repoPath: "/mnt/rshb/debit-card-products",
		searchIn: "",
	});

const noMergeBaseMergeError = () =>
	new LibGit2Error(
		"git (merge, 1, 22, 3)",
		"tried to merge theirs branch origin/master (oid 111) into master (oid 222) but ancestor was not found\noriginal git error: no merge base found; class=Merge (22); code=NotFound (-3)",
		1,
		22,
		3,
		"merge",
		{ repoPath: "/mnt/rshb/debit-card-products" },
	);

describe("GitCommands — no merge base found", () => {
	const fp = new DiskFileProvider("/mnt/rshb");
	const git = new GitCommands(fp, new Path("debit-card-products"));

	beforeEach(() => {
		mockCountFailure = null;
		mockMergeFailure = null;
		mockHasMergeConflictsFailure = null;
	});

	test("countChangedFiles wraps no merge base found as a handled GitError instead of leaking LibGit2Error", async () => {
		mockCountFailure = noMergeBaseCountError();

		const thrown = await git.countChangedFiles("").catch((e) => e);
		expect(thrown).toBeInstanceOf(GitError);
		expect((thrown as GitError).props.errorCode).toBe(GitErrorCode.NoMergeBaseError);

		const described = describeError(overTheWire(thrown as GitError));
		expect(described.kind).toBe("user-action");
		expect(described.showCause).toBe(false);
		expect(described.title).toBe(t("git.error.no-merge-base.title"));
		expect(described.message).toBe(t("git.error.no-merge-base.message"));
		expect(described.message).not.toContain("no merge base found");
		expect(described.message).not.toContain("Args:");
	});

	test("countChangedFiles still rethrows an unclassified LibGit2Error", async () => {
		const raw = new LibGit2Error("git (count_changed_files, 1, 3, 1)", "object not found", 1, 3, 1);
		mockCountFailure = raw;

		await expect(git.countChangedFiles("")).rejects.toBe(raw);
	});

	test("merge wraps no merge base found as a handled GitError with caller merge", async () => {
		mockMergeFailure = noMergeBaseMergeError();

		const thrown = await git.merge({} as GitSourceData, { theirs: "origin/master" }).catch((e) => e);
		expect(thrown).toBeInstanceOf(GitError);
		expect((thrown as GitError).props.errorCode).toBe(GitErrorCode.NoMergeBaseError);
		expect((thrown as GitError).props.caller).toBe("merge");

		const described = describeError(overTheWire(thrown as GitError));
		expect(described.title).toBe(t("git.error.no-merge-base.merge-title"));
		expect(described.message).toBe(t("git.error.no-merge-base.merge-message"));
	});

	test("hasMergeConflictsWithRemoteBranch wraps no merge base found with caller merge", async () => {
		mockHasMergeConflictsFailure = new LibGit2Error(
			"git (hasMergeConflicts, 1, 22, 3)",
			"no merge base found",
			1,
			22,
			3,
			"hasMergeConflicts",
			{ repoPath: "/mnt/rshb/debit-card-products", branch: "origin/master" },
		);

		const thrown = await git
			.hasMergeConflictsWithRemoteBranch("origin/master", {} as GitSourceData)
			.catch((e) => e);
		expect(thrown).toBeInstanceOf(GitError);
		expect((thrown as GitError).props.errorCode).toBe(GitErrorCode.NoMergeBaseError);
		expect((thrown as GitError).props.caller).toBe("merge");

		const described = describeError(overTheWire(thrown as GitError));
		expect(described.title).toBe(t("git.error.no-merge-base.merge-title"));
		expect(described.message).toBe(t("git.error.no-merge-base.merge-message"));
	});

	test("pull wraps no merge base found from merge with caller pull", async () => {
		mockMergeFailure = noMergeBaseMergeError();
		const fetchSpy = jest.spyOn(git, "fetch").mockResolvedValue();

		try {
			const thrown = await git.pull({} as GitSourceData).catch((e) => e);
			expect(thrown).toBeInstanceOf(GitError);
			expect((thrown as GitError).props.errorCode).toBe(GitErrorCode.NoMergeBaseError);
			expect((thrown as GitError).props.caller).toBe("pull");
		} finally {
			fetchSpy.mockRestore();
		}
	});

	test("pull preserves caller pull for merge conflicts", async () => {
		mockMergeFailure = new LibGit2Error("git (merge, 1, 22, 22)", "merge conflict", 1, 22, 22, "merge");
		const fetchSpy = jest.spyOn(git, "fetch").mockResolvedValue();

		try {
			const thrown = await git.pull({} as GitSourceData).catch((e) => e);
			expect(thrown).toBeInstanceOf(GitError);
			expect((thrown as GitError).props.errorCode).toBe(GitErrorCode.MergeConflictError);
			expect((thrown as GitError).props.caller).toBe("pull");
		} finally {
			fetchSpy.mockRestore();
		}
	});
});
