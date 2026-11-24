import applyView from "./applyView";

let mockCanRead = true;
jest.mock("@ext/security/logic/SecurityRules", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { canReadCatalog: () => mockCanRead },
}));

const setup = (visibleLogicPaths: string[]) => {
	const applyViewOnProvider = jest.fn().mockResolvedValue(undefined);
	const catalog = {
		name: "docs",
		customProviders: { viewProvider: { applyView: applyViewOnProvider } },
		getItems: () => [],
		getPathname: async (article: { logicPath: string }) => article.logicPath,
	};
	const getArticleOfCatalog = jest.fn((_catalog, path: string[]) => {
		const logicPath = path.join("/");
		if (logicPath === "docs") return { article: { logicPath: visibleLogicPaths[0] } };
		return { article: visibleLogicPaths.includes(logicPath) ? { logicPath } : null };
	});
	Reflect.set(applyView, "_app", {
		wm: { current: () => ({ getCatalog: jest.fn().mockResolvedValue(catalog) }) },
		sitePresenterFactory: { fromContext: () => ({ getArticleOfCatalog }) },
	});
	return { applyViewOnProvider, catalog };
};

describe("catalog/views/apply", () => {
	beforeEach(() => {
		mockCanRead = true;
	});

	it("answers a user who may not read the catalog with no redirect and applies nothing", async () => {
		mockCanRead = false;
		const { applyViewOnProvider } = setup(["docs/visible"]);

		const result = await applyView.do({ catalogName: "docs", viewId: "view", ctx: { user: {} } as never });

		expect(applyViewOnProvider).not.toHaveBeenCalled();
		expect(result).toEqual({ redirectTo: null });
	});

	it("redirects to the first visible article when the open one is filtered out by the view", async () => {
		const { applyViewOnProvider, catalog } = setup(["docs/visible"]);

		const result = await applyView.do({
			catalogName: "docs",
			viewId: "view",
			articleLogicPath: "docs/hidden",
			ctx: { user: {} } as never,
		});

		expect(applyViewOnProvider).toHaveBeenCalledWith(catalog, "view");
		expect(result).toEqual({ redirectTo: "docs/visible" });
	});

	it("keeps the open article when the view still shows it", async () => {
		setup(["docs/visible", "docs/open"]);

		const result = await applyView.do({
			catalogName: "docs",
			viewId: "view",
			articleLogicPath: "docs/open",
			ctx: { user: {} } as never,
		});

		expect(result).toEqual({ redirectTo: null });
	});
});
