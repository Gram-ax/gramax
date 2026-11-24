import type { CommandTree } from "@app/commands";
import type Context from "@core/Context/Context";
import { PageDataType } from "@core/RouterPath/logic/getPageDataByPathname";
import { resolvePageDataByPathname } from "@ext/enterprise/pathname/resolvePageDataByPathname";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";
import resolvePageData from "./resolvePageData";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: () => "tauri",
}));
jest.mock("@ext/enterprise/pathname/resolvePageDataByPathname", () => ({
	resolvePageDataByPathname: jest.fn(),
}));

const homeContext = { conf: {} };
const commands = {
	page: {
		getHomePageData: { do: jest.fn().mockResolvedValue({ data: {}, context: homeContext }) },
		getArticlePageData: { do: jest.fn().mockResolvedValue({ data: {}, context: {} }) },
	},
} as unknown as CommandTree;

const wm = {
	maybeCurrent: () => ({ config: async () => ({ enterpriseCloud: { url: "https://abc12.gram.ax" } }) }),
} as unknown as WorkspaceManager;

const ctx = {} as Context;

describe("resolvePageData", () => {
	beforeEach(() => {
		jest.mocked(resolvePageDataByPathname).mockResolvedValue({
			pageData: { type: PageDataType.article, itemLogicPath: ["cloud-progress"] },
			pathnameData: null,
		});
	});

	afterEach(() => jest.clearAllMocks());

	it("asks to switch the organization for a link to another GES Cloud organization", async () => {
		const page = await resolvePageData(commands, wm, {
			ctx,
			path: "/6dtad%2F4ap/cloud-progress/master/-/cloud-progress",
			linkHost: "6dtad.gram.ax",
		});

		expect(page).toEqual({
			page: "home",
			data: {},
			context: { ...homeContext, gesCloudLinkOrganizationId: "6dtad" },
		});
		expect(resolvePageDataByPathname).not.toHaveBeenCalled();
	});

	it.each([
		["a link to the current organization", "/abc12%2F4ap/cloud-progress/master/-/cloud-progress", "abc12.gram.ax"],
		["a link without a host", "/6dtad%2F4ap/cloud-progress/master/-/cloud-progress", undefined],
		["a link from another storage", "/6dtad%2F4ap/cloud-progress/master/-/cloud-progress", "docs.company.com"],
	])("resolves %s as usual", async (_, path, linkHost) => {
		const page = await resolvePageData(commands, wm, { ctx, path, linkHost });

		expect(page.page).toBe("article");
		expect(resolvePageDataByPathname).toHaveBeenCalled();
	});
});
