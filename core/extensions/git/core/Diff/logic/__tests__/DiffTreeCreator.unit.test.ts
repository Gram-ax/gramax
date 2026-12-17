import { getExecutingEnvironment } from "@app/resolveModule/env";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import DiffTreeCreator from "@ext/git/core/Diff/logic/DiffTreeCreator";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: jest.fn(() => "tauri"),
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
	beforeEach(() => {
		jest.mocked(getExecutingEnvironment).mockReturnValue("tauri");
	});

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
		const order: string[] = [];
		const flushGitStaging = jest.fn(async () => {
			order.push("flush");
		});
		const add = jest.fn(async () => {
			order.push("add");
		});
		await stageIndex({ gvc: { add }, flushGitStaging });
		expect(order).toEqual(["flush", "add"]);
	});

	test("awaits flushGitStaging in web before skipping gvc.add", async () => {
		jest.mocked(getExecutingEnvironment).mockReturnValue("web");
		let finishFlush: () => void;
		const flushGitStaging = jest.fn(
			() =>
				new Promise<void>((resolve) => {
					finishFlush = resolve;
				}),
		);
		const add = jest.fn().mockResolvedValue(undefined);

		let settled = false;
		const run = stageIndex({ gvc: { add }, flushGitStaging }).then(() => {
			settled = true;
		});

		await Promise.resolve();
		expect(flushGitStaging).toHaveBeenCalledTimes(1);
		expect(settled).toBe(false);

		finishFlush();
		await run;

		expect(settled).toBe(true);
		expect(add).not.toHaveBeenCalled();
	});

	test("skips flushGitStaging in web when the repository is broken or missing", async () => {
		jest.mocked(getExecutingEnvironment).mockReturnValue("web");
		const flushGitStaging = jest.fn().mockResolvedValue(undefined);
		const add = jest.fn().mockResolvedValue(undefined);
		const broken = Object.create(BrokenRepository.prototype) as BrokenRepository;
		Object.defineProperty(broken, "gvc", { value: { add } });
		Object.defineProperty(broken, "flushGitStaging", { value: flushGitStaging });

		await stageIndex(broken);
		await stageIndex({ gvc: null, flushGitStaging });
		await stageIndex(null);

		expect(flushGitStaging).not.toHaveBeenCalled();
		expect(add).not.toHaveBeenCalled();
	});
});
