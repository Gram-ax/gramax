import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import DiffTreeCreator from "@ext/git/core/Diff/logic/DiffTreeCreator";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: () => "tauri",
}));

/** `_gitIndexAddInDesktop` is private, and it is the whole subject of this suite: everything after
 *  it in `getDiffTree` needs a real catalog on disk, which these tests deliberately do not build. */
type IndexStager = {
	// biome-ignore lint/style/useNamingConvention: mirrors the private member name being called
	_gitIndexAddInDesktop: () => Promise<void>;
};

const stageIndex = (repo: unknown) => {
	const catalog = { repo } as Catalog;
	const creator = new DiffTreeCreator(null, null, null, catalog, null);
	return (creator as unknown as IndexStager)._gitIndexAddInDesktop();
};

describe("DiffTreeCreator — staging the index before a diff", () => {
	test("a catalog without a git repository is skipped instead of failing with a raw libgit2 error", async () => {
		// Reported case: `.git` is gone, but `repo.gvc` is still a live object, so the old
		// `if (this._gvc)` guard let `add` through and libgit2 answered
		// "could not find repository at '<path>'" (class 6 / code 3).
		const add = jest.fn().mockRejectedValue(new Error("could not find repository at '/tmp/new-catalog'"));
		const repo = Object.create(BrokenRepository.prototype) as BrokenRepository;
		Object.defineProperty(repo, "gvc", { value: { add } });

		await expect(stageIndex(repo)).resolves.toBeUndefined();
		expect(add).not.toHaveBeenCalled();
	});

	test("a catalog with no repository at all is skipped", async () => {
		await expect(stageIndex(null)).resolves.toBeUndefined();
	});

	test("a repository without version control is skipped", async () => {
		await expect(stageIndex({ gvc: null })).resolves.toBeUndefined();
	});

	test("a healthy repository still gets its index staged", async () => {
		const add = jest.fn().mockResolvedValue(undefined);
		await stageIndex({ gvc: { add } });
		expect(add).toHaveBeenCalledTimes(1);
	});
});
