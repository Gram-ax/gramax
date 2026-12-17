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
		await expect(setup()()).resolves.toEqual({ content: "", tree: { type: "doc", content: [] } });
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

describe("a commit side of a comparison", () => {
	test("is read from the scoped catalog at the path of the catalog it is asked for", async () => {
		const scoped = { getItemRefPath: (path: Path) => path, findItemByItemPath: () => null, customProviders: {} };
		const getScopedCatalog = jest.fn().mockResolvedValue(scoped);
		const repo = {
			events: { on: jest.fn() },
			gvc: { showFileContent: jest.fn().mockResolvedValue("text") },
			scopedCatalogs: { getScopedCatalog },
		};
		const loader = new DiffItemContent(
			{ repo, basePath: new Path("before-rename") } as never,
			{
				fp: { getItemRef: (path: Path) => ({ path }) },
			} as never,
		);

		await loader.getContent({ commit: "head" }, new Path("a.md"), null, false, {
			basePath: new Path("after-rename"),
		} as never);

		expect(getScopedCatalog.mock.calls[0][0].value).toBe("after-rename");
	});
});
