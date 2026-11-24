import GitError from "@ext/git/core/GitCommands/errors/GitError";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import { getGitErrorCode } from "@ext/git/core/GitCommands/errors/logic/getGitErrorText";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";

describe("The class of a git failure", () => {
	test("is read from a git error, a libgit2 error, and either one as plain data", () => {
		const libgit2 = new LibGit2Error("git (clone, 1, 34, 401)", "Unauthorized", 1, 34, 401, "clone", {});
		expect(getGitErrorCode(libgit2)).toBe(GitErrorCode.NotAuthorizedError);
		expect(
			getGitErrorCode(
				new GitError(GitErrorCode.RemoteRepositoryNotFoundError, libgit2, {
					repositoryPath: "kit",
					remoteUrl: "x",
				}),
			),
		).toBe(GitErrorCode.RemoteRepositoryNotFoundError);
		expect(getGitErrorCode({ props: { errorCode: "NotAuthorizedError" } })).toBe(GitErrorCode.NotAuthorizedError);
		expect(getGitErrorCode({ code: "HttpError" })).toBe(GitErrorCode.HttpError);
	});

	test("is none for a code git does not have, however an object names it", () => {
		for (const code of ["toString", "constructor", "__proto__", "hasOwnProperty", "ENOSPC", 401])
			expect(getGitErrorCode({ code })).toBeUndefined();
		expect(getGitErrorCode(null)).toBeUndefined();
		expect(getGitErrorCode(new Error("plain"))).toBeUndefined();
	});
});
