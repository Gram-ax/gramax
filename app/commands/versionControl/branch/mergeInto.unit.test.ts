import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import mergeInto from "./mergeInto";

const user = (mainBranchProtected: boolean) => ({
	getEnterpriseInfo: () => ({ catalogsProps: { docs: { mainBranch: "master", mainBranchProtected } } }),
	type: "enterprise",
});

const setup = () => {
	const merge = jest.fn().mockResolvedValue([]);
	const catalog = {
		name: "docs",
		repo: {
			getState: async () => ({ inner: { value: "default" } }),
			merge,
			storage: { getSourceName: async () => "origin" },
		},
		update: jest.fn(),
	};
	Reflect.set(mergeInto, "_app", {
		rp: { getSourceData: () => ({}) },
		wm: { current: () => ({ getContextlessCatalog: async () => catalog }) },
	});
	return merge;
};

const run = (mainBranchProtected: boolean, branchName = "master", isMergeRequest = false) =>
	mergeInto.do({
		branchName,
		catalogName: "docs",
		ctx: { user: user(mainBranchProtected) } as never,
		deleteAfterMerge: true,
		isMergeRequest,
	});

// A merge stopped on a conflict there is finished only by publishing into the branch nobody may
// publish into: the reader was left on it with no way out.
test("refuses an instant merge into the protected main branch", async () => {
	const merge = setup();

	await expect(run(true)).rejects.toBeInstanceOf(DefaultError);
	expect(merge).not.toHaveBeenCalled();
});

test("merges into the main branch when it is not protected, or through a merge request", async () => {
	const merge = setup();

	await run(false);
	await run(true, "master", true);
	await run(true, "feature");

	expect(merge).toHaveBeenCalledTimes(3);
});
