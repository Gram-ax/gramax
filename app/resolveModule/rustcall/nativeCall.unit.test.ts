import { isNotFound } from "@core/FileProvider/DiskFileProvider/DFPIOError";
import { LibGit2Error } from "@ext/git/core/GitCommands/errors/LibGit2Error";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import { createNativeCall } from "./nativeCall";

const stacklessError = (payload: object) => {
	const error = new Error(JSON.stringify(payload));
	error.stack = undefined;
	return error;
};

const rejecting = (name: string, payload: object) =>
	createNativeCall({
		[name]: async () => {
			throw stacklessError(payload);
		},
	});

const failureOf = (call: Promise<unknown>) => call.catch((e) => e) as Promise<LibGit2Error>;

describe("createNativeCall", () => {
	const missingInTree = {
		subset: 1,
		class: 14,
		code: 3,
		message: "the path 'a.pdf' does not exist in the given tree",
	};

	it("reads a git error out of a napi error without a stack", async () => {
		const call = rejecting("read_file", { name: "Git", ...missingInTree });
		const scope = { kind: "git", repo: "/repo", scope: "HEAD" };

		const error = await failureOf(call("fs.read_file", { scope, path: "a.pdf" }));

		expect(error).toBeInstanceOf(LibGit2Error);
		expect(error.code).toBe(GitErrorCode.FileNotFoundError);
	});

	it("reads an io error out of a napi error without a stack", async () => {
		const call = rejecting("read_file", { name: "NotFound", message: "No such file or directory" });
		const scope = { kind: "disk", root: "/data" };

		const error = await failureOf(call("fs.read_file", { scope, path: "a.pdf" }));

		expect(isNotFound(error)).toBe(true);
	});

	it("reads a git command's error out of a napi error without a stack", async () => {
		const call = rejecting("git_read_file", missingInTree);

		const error = await failureOf(call("git.git_read_file", { repoPath: "/repo", path: "a.pdf" }));

		expect(error).toBeInstanceOf(LibGit2Error);
		expect(error.code).toBe(GitErrorCode.FileNotFoundError);
	});

	it("rejects a clone when Bun resolves the native promise with a Git error", async () => {
		const call = createNativeCall({
			clone: async () =>
				stacklessError({
					subset: 1,
					class: 34,
					code: 16,
					message: "server requires authentication that we do not support",
				}),
		});

		await expect(call("git.clone")).rejects.toMatchObject({ code: GitErrorCode.RemoteRepositoryNotFoundError });
	});
});
