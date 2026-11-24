/** @jest-environment node */
import type Context from "@core/Context/Context";
import reset from "./reset";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
	getCurrentLanguage: () => "ru",
}));

const run = (isReadOnly: boolean) => {
	const fetch = jest.fn();
	const checkoutIfCurrentBranchNotExist = jest.fn().mockResolvedValue({ hasCheckout: false });
	const branch = { getData: () => ({ name: "feature", lastCommitOid: "head" }), toString: () => "feature" };
	const catalog = {
		repo: {
			isBare: true,
			storage: { fetch, getSourceName: async () => "gitlab.example.com" },
			checkoutIfCurrentBranchNotExist,
			gvc: { getHeadCommit: async () => "head", resetBranches: async () => [branch] },
			mergeRequests: { list: async () => [] },
		},
	};
	const app = {
		conf: { isReadOnly },
		rp: { getSourceData: () => ({ isInvalid: false }) },
		wm: { current: () => ({ getContextlessCatalog: async () => catalog }) },
	};
	Reflect.set(reset, "_app", app);
	return { fetch, checkoutIfCurrentBranchNotExist, result: reset.do({ ctx: {} as Context, catalogName: "docs" }) };
};

describe("versionControl/branch/reset", () => {
	test("on DocPortal a reader gets the branches the server already has, without a fetch or a checkout", async () => {
		const { fetch, checkoutIfCurrentBranchNotExist, result } = run(true);

		expect(await result).toEqual([expect.objectContaining({ name: "feature", branchHashSameAsHead: true })]);
		expect(fetch).not.toHaveBeenCalled();
		expect(checkoutIfCurrentBranchNotExist).not.toHaveBeenCalled();
	});

	test("in the editor the branches are fetched first", async () => {
		const { fetch, result } = run(false);

		await result;

		expect(fetch).toHaveBeenCalled();
	});
});
