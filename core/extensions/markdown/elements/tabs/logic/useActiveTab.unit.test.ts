import { useArticleTabsStore } from "@ext/markdown/elements/tabs/logic/ArticleTabsStore";
import useActiveTab from "@ext/markdown/elements/tabs/logic/useActiveTab";
import { act, renderHook } from "@testing-library/react";

describe("useActiveTab", () => {
	beforeEach(() => {
		localStorage.clear();
		useArticleTabsStore.setState({ active: {} });
	});

	it("keeps the tab locally and leaves the store alone without a key", () => {
		const { result } = renderHook(() => useActiveTab(null, [0, 1]));

		act(() => result.current[1](1));

		expect(result.current[0]).toBe(1);
		expect(useArticleTabsStore.getState().active).toEqual({});
	});

	it("writes the tab to the store under the key", () => {
		const { result } = renderHook(() => useActiveTab("a#0", [0, 1]));

		act(() => result.current[1](1));

		expect(result.current[0]).toBe(1);
		expect(useArticleTabsStore.getState().active["a#0"]).toBe(1);
	});

	it("falls back to the first visible tab when the saved one is gone", () => {
		useArticleTabsStore.setState({ active: { "a#0": 5 } });

		const { result } = renderHook(() => useActiveTab("a#0", [2, 3]));

		expect(result.current[0]).toBe(2);
	});

	it("returns the saved tab when it is visible", () => {
		useArticleTabsStore.setState({ active: { "a#0": 1 } });

		const { result } = renderHook(() => useActiveTab("a#0", [0, 1]));

		expect(result.current[0]).toBe(1);
	});

	it("falls back to the first visible tab when the saved one is hidden", () => {
		useArticleTabsStore.setState({ active: { "a#0": 0 } });

		const { result } = renderHook(() => useActiveTab("a#0", [1, 2]));

		expect(result.current[0]).toBe(1);
	});
});
