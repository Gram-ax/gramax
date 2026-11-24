import { renderHook } from "@testing-library/react";
import { useIsWorkspaceTemplate } from "./useIsWorkspaceTemplate";

let mockCatalogName: string | undefined = "shared";
let mockBasePath: string | undefined = ".workspace/tools";
let mockLogicPath: string | undefined = "shared/templates/one";
let mockTools: { catalogName: string } | null = { catalogName: "shared" };

jest.mock("@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider", () => ({
	useArticlePropsStore: (selector: (state: object) => unknown) => selector({ data: { logicPath: mockLogicPath } }),
}));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: object) => unknown) =>
		selector({ data: { name: mockCatalogName, basePath: mockBasePath } }),
}));
jest.mock("./useWorkspaceToolsStore", () => ({ useEnabledToolsState: () => mockTools }));

describe("useIsWorkspaceTemplate", () => {
	beforeEach(() => {
		mockCatalogName = "shared";
		mockBasePath = ".workspace/tools";
		mockLogicPath = "shared/templates/one";
		mockTools = { catalogName: "shared" };
	});

	it.each([
		["shared/templates/one", true],
		["shared/templates/folder/one", true],
		["shared/templates", false],
		["shared/fragments/one", false],
		["shared/skills/one", false],
		["shared/templates-other/one", false],
		[undefined, false],
	])("identifies %s as template mode: %s", (logicPath, expected) => {
		mockLogicPath = logicPath;
		const { result } = renderHook(() => useIsWorkspaceTemplate());
		expect(result.current).toBe(expected);
	});

	it("keeps ordinary catalog templates out of workspace template mode", () => {
		mockBasePath = "shared";
		const { result } = renderHook(() => useIsWorkspaceTemplate());
		expect(result.current).toBe(false);
	});

	it("uses template mode from the first render while the tools status loads", () => {
		mockTools = null;
		const { result, rerender } = renderHook(() => useIsWorkspaceTemplate());
		expect(result.current).toBe(true);
		mockTools = { catalogName: "shared" };
		rerender();
		expect(result.current).toBe(true);
	});

	it("does not infer a workspace template when the catalog path is unavailable", () => {
		mockBasePath = undefined;
		const { result } = renderHook(() => useIsWorkspaceTemplate());
		expect(result.current).toBe(false);
	});
});
