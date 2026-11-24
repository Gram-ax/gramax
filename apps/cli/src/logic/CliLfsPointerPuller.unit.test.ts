import type MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import Path from "@core/FileProvider/Path/Path";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import getGitError from "@ext/git/core/GitCommands/errors/logic/getGitError";
import type GitCommands from "@ext/git/core/GitCommands/GitCommands";
import CliLfsPointerPuller, { LFS_TOKEN_ENV } from "./CliLfsPointerPuller";

jest.mock("@app/resolveModule/rustcall/cli", () => ({ hasNativeGit: () => true }));
jest.mock("@core/GitLfs/logic/resolveLfsPullTarget", () => ({ resolveLfsPullTarget: () => undefined }));

const POINTER = Buffer.from("version https://git-lfs.github.com/spec/v1\noid sha256:abcdef0123\nsize 10\n");

/** Fails the pull the way `GitCommands.pullLfsObjects` does: the native error, passed through `getGitError`. */
const pullerFailingWith = (reason: string) => {
	const git = {
		repoPath: { subDirectory: (p: Path) => p },
		pullLfsObjects: () => {
			const error = new LibGit2Error(
				"git (pull_lfs_objects, 2, <unknown class>, <unknown code>)",
				reason,
				2,
				undefined,
				undefined,
				"pull_lfs_objects",
				{ repoPath: "/site" },
			);
			return Promise.reject(getGitError(error, { repositoryPath: "/site" }));
		},
	} as unknown as GitCommands;
	return new CliLfsPointerPuller({} as MountFileProvider, git);
};

describe("CliLfsPointerPuller — the LFS server refused access", () => {
	test("points at the token, whichever way the error was classified", async () => {
		const pull = pullerFailingWith("remote: access denied").pull(new Path("img/a.png"), POINTER);
		await expect(pull).rejects.toThrow("нет доступа к хранилищу LFS");
		await expect(pull).rejects.toThrow(`Проверьте токен в ${LFS_TOKEN_ENV}`);
	});

	test("any other LFS failure keeps its own reason", async () => {
		const pull = pullerFailingWith("remote: checksum mismatch").pull(new Path("img/a.png"), POINTER);
		await expect(pull).rejects.toThrow("remote: checksum mismatch");
	});
});
