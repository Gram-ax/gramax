import GitError from "@ext/git/core/GitCommands/errors/GitError";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import findConflictingBranches from "./findConflictingBranches";

const setup = (byBranch: Record<string, string[] | Error>) => {
	const hasMergeConflictsWithRemoteBranch = jest.fn(async (branch: string) => {
		const answer = byBranch[branch];
		if (answer instanceof Error) throw answer;
		return answer;
	});
	const catalog = {
		repo: { gvc: { hasMergeConflictsWithRemoteBranch }, storage: { getSourceName: async () => "o" } },
	};
	Reflect.set(findConflictingBranches, "_app", {
		rp: { getSourceData: () => ({}) },
		wm: { current: () => ({ getContextlessCatalog: async () => catalog }) },
	});
	return (branches: string[]) => findConflictingBranches.do({ catalogName: "docs", ctx: {} as never, branches });
};

test("names every remote branch the current one cannot be merged with cleanly, with the conflicting files", async () => {
	const find = setup({ "origin/master": [], "origin/vklady": ["tarify.md"], "origin/ipoteka": ["a.md", "b.md"] });
	expect(await find(["master", "vklady", "ipoteka"])).toEqual({ vklady: ["tarify.md"], ipoteka: ["a.md", "b.md"] });
});

test("leaves out the request file every request branch adds, which a merge moves to the archive first", async () => {
	const find = setup({
		"origin/vklady": [".gramax/mr/open.yaml"],
		"origin/ipoteka": ["docs/.gramax/mr/open.yaml", "docs/tarify.md"],
	});
	expect(await find(["vklady", "ipoteka"])).toEqual({ ipoteka: ["docs/tarify.md"] });
});

test("skips a branch that is not fetched yet, as the check before publishing does", async () => {
	const find = setup({
		"origin/gone": new GitError(GitErrorCode.NotFoundError, null, {}),
		"origin/vklady": ["tarify.md"],
	});
	expect(await find(["gone", "vklady"])).toEqual({ vklady: ["tarify.md"] });
});

test("skips a branch with no shared history against the current branch", async () => {
	const find = setup({
		"origin/recreated": new GitError(GitErrorCode.NoMergeBaseError, null, {}),
		"origin/vklady": ["tarify.md"],
	});
	expect(await find(["recreated", "vklady"])).toEqual({ vklady: ["tarify.md"] });
});

test("lets any other git failure through instead of reading it as no conflict", async () => {
	const find = setup({ "origin/vklady": new GitError(GitErrorCode.HealthcheckFailed, null, {}) });
	await expect(find(["vklady"])).rejects.toBeInstanceOf(GitError);
});

test("lets an unexpected failure through", async () => {
	const find = setup({ "origin/master": new TypeError("broken") });
	await expect(find(["master"])).rejects.toBeInstanceOf(TypeError);
});
