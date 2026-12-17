import { renderHook } from "@testing-library/react";
import { useAgentOpenCatalogPaths } from "./useAgentOpenCatalogPaths";

describe("useAgentOpenCatalogPaths", () => {
	test("reports nothing open outside a catalog page", () => {
		const { result } = renderHook(() => useAgentOpenCatalogPaths());

		expect(result.current).toEqual({ openCatalogName: null, openItemPath: null });
	});
});
