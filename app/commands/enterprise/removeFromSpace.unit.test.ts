/** @jest-environment node */
import type Context from "@core/Context/Context";
import removeFromSpace from "./removeFromSpace";

const mockDeleteResource = jest.fn();
jest.mock("@ext/enterprise/EnterpriseApi", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn().mockImplementation(() => ({ deleteResource: mockDeleteResource })),
}));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
	getCurrentLanguage: () => "ru",
}));

const GES_URL = "https://ges.example.com";
const ctx = {} as Context;

const run = (token: string | undefined, repo: string | undefined) => {
	const removeCatalog = jest.fn();
	const app = {
		wm: {
			current: () => ({
				getBaseCatalog: async () => undefined,
				config: async () => ({ enterprise: { gesUrl: GES_URL } }),
				path: () => "workspace",
				removeCatalog,
			}),
		},
		rp: { getSourceDatas: () => (token ? [{ sourceType: "gitLab", domain: "ges.example.com", token }] : []) },
		enterpriseCloudManager: { getConfig: async () => ({ url: "", enabled: false }) },
	};
	Reflect.set(removeFromSpace, "_app", app);
	return { removeCatalog, result: removeFromSpace.do({ ctx, catalogName: "docs", repo }) };
};

describe("enterprise/removeFromSpace for a catalog that is not loaded", () => {
	beforeEach(() => mockDeleteResource.mockReset().mockResolvedValue(true));

	test("fails without an enterprise token", async () => {
		await expect(run(undefined, "group/docs").result).rejects.toThrow();
		expect(mockDeleteResource).not.toHaveBeenCalled();
	});

	test("deletes the resource by the repo of the card", async () => {
		const { result, removeCatalog } = run("token", "group/docs");

		await result;

		expect(mockDeleteResource).toHaveBeenCalledWith("token", "group/docs");
		expect(removeCatalog).toHaveBeenCalledWith("docs");
	});
});
