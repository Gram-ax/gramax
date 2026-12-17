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

test("enables mergeTargetOnConflict for an instant merge into the protected main branch", async () => {
	const merge = setup();

	await run(true);

	expect(merge).toHaveBeenCalledWith(
		expect.objectContaining({ mergeTargetOnConflict: true, targetBranch: "master" }),
	);
});

test("does not enable mergeTargetOnConflict when target is unprotected, not main, or a merge request", async () => {
	const merge = setup();

	await run(false);
	await run(true, "master", true);
	await run(true, "feature");

	expect(merge).toHaveBeenCalledTimes(3);
	expect(merge).toHaveBeenNthCalledWith(1, expect.objectContaining({ mergeTargetOnConflict: false }));
	expect(merge).toHaveBeenNthCalledWith(2, expect.objectContaining({ mergeTargetOnConflict: false }));
	expect(merge).toHaveBeenNthCalledWith(3, expect.objectContaining({ mergeTargetOnConflict: false }));
});
