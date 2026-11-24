import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import type GitError from "@ext/git/core/GitCommands/errors/GitError";
import { healthcheckEvents } from "@ext/git/core/GitCommands/errors/HealthcheckEvents";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import GitCommands from "@ext/git/core/GitCommands/GitCommands";

let mockFailure: Error;

jest.mock("@ext/git/core/GitCommands/LibGit2Commands", () =>
	jest.fn().mockImplementation(() => ({
		getCurrentBranch: () => Promise.reject(mockFailure),
		getCurrentBranchName: () => Promise.reject(mockFailure),
	})),
);

const branchInfoFailure = (reason: string, subset: number, klass: number, code: number) =>
	new LibGit2Error(`git (branch_info, ${subset}, ${klass}, ${code})`, reason, subset, klass, code, "branch_info");

const BRANCH_GONE = branchInfoFailure("cannot locate remote-tracking branch", 1, 4, 3);
const UNBORN = branchInfoFailure("reference 'refs/heads/main' not found", 3, 4, 9);
const NO_REPOSITORY = branchInfoFailure("could not find repository at '/workspace/catalog'", 1, 6, 3);
const LOCKED_REF_FILE = branchInfoFailure(
	"failed open - '/workspace/catalog/.git/refs/heads/main' is locked: Permission denied",
	1,
	2,
	14,
);
const LOCKED_REF = branchInfoFailure("failed to lock file '.git/refs/heads/main.lock' for writing", 1, 4, 14);

describe("GitCommands with an unreadable current branch", () => {
	const fp = new DiskFileProvider("/workspace");
	const git = new GitCommands(fp, new Path("catalog"));

	const reads = [
		["getCurrentBranch", () => git.getCurrentBranch()],
		["getCurrentBranchName", () => git.getCurrentBranchName()],
	] as const;

	const failWith = async (failure: Error, read: () => Promise<unknown>) => {
		mockFailure = failure;
		const events: { repoPath: string; error: Error }[] = [];
		const token = healthcheckEvents.on("healthcheck-failed", (event) => {
			events.push(event);
		});

		const thrown = (await read().catch((e) => e)) as GitError;
		healthcheckEvents.off(token);
		return { thrown, events };
	};

	describe.each(reads)("%s", (_, read) => {
		it.each([
			["a branch HEAD names that cannot be found", BRANCH_GONE],
			["an unborn branch", UNBORN],
			["no repository at the path", NO_REPOSITORY],
		])("marks the repository broken with the branch error it throws: %s", async (_, failure) => {
			const { thrown, events } = await failWith(failure, read);

			expect(thrown.props.errorCode).toBe(GitErrorCode.CurrentBranchNotFoundError);
			expect(thrown.props.repositoryBroken).toBe(true);
			expect(events).toHaveLength(1);
			expect(events[0].repoPath).toBe("/workspace/catalog");
			expect(events[0].error).toBe(thrown);
		});

		it.each([
			["a ref file another process holds", LOCKED_REF_FILE],
			["a locked ref", LOCKED_REF],
			["an error that is no libgit2 failure", new Error("the worker is busy")],
		])("throws the branch error and leaves the repository healthy: %s", async (_, failure) => {
			const { thrown, events } = await failWith(failure, read);

			expect(thrown.props.errorCode).toBe(GitErrorCode.CurrentBranchNotFoundError);
			expect(thrown.props.repositoryBroken).toBe(false);
			expect(events).toHaveLength(0);
		});
	});
});
