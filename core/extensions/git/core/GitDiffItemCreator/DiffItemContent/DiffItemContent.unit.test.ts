import Path from "@core/FileProvider/Path/Path";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import DiffItemContent from "./DiffItemContent";

describe("a comparison side deleted in an article conflict", () => {
	const missing = new GitError(GitErrorCode.FileNotFoundError, null, {});
	const setup = (incoming: object | null = null, failure: Error = missing) => {
		const repo = {
			events: { on: jest.fn() },
			gvc: { showFileContent: jest.fn().mockRejectedValue(failure) },
			conflictManifest: {
				read: jest.fn().mockResolvedValue({
					files: { "a.md": { base: {}, mineFallback: {}, incoming } },
				}),
			},
		};
		const loader = new DiffItemContent({ repo } as never, { fp: {} } as never);
		return (isResource = false) => loader.getContent({ commit: "head" }, new Path("a.md"), null, isResource, null);
	};

	test("loads an empty comparison side when the incoming side deleted the article", async () => {
		await expect(setup()()).resolves.toEqual({ content: "", editTree: { type: "doc", content: [] } });
	});

	test("does not hide a missing file in other conflicts", async () => {
		await expect(setup({})()).rejects.toBe(missing);
	});

	test("does not hide other git failures", async () => {
		const failure = new Error("cannot read repository");
		await expect(setup(null, failure)()).rejects.toBe(failure);
	});

	test("keeps resource failures visible", async () => {
		await expect(setup()(true)).rejects.toBe(missing);
	});
});
