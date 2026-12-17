import { useSidebarsPinStore } from "@core-ui/ContextServices/Sidebars/SidebarsPinStore";
import { act, renderHook } from "@testing-library/react";
import { useCatalogViewportWidthStore, useIsRightNavigationCollapsed } from "./catalogViewportWidthStore";

describe("right navigation visibility", () => {
	beforeEach(() => {
		useSidebarsPinStore.setState({ isLeftPinned: true });
		useCatalogViewportWidthStore.setState({ width: null });
	});

	it.each([1300, 1920, 2560])("collapses with the left navigation at %i px and restores on reopening", (width) => {
		useCatalogViewportWidthStore.setState({ width });
		const { result } = renderHook(useIsRightNavigationCollapsed);
		expect(result.current).toBe(false);

		act(() => useSidebarsPinStore.getState().setLeftPinned(false));
		expect(result.current).toBe(true);

		act(() => useSidebarsPinStore.getState().setLeftPinned(true));
		expect(result.current).toBe(false);
	});

	it("stays collapsed on a narrow viewport when the left navigation reopens", () => {
		useCatalogViewportWidthStore.setState({ width: 900 });
		useSidebarsPinStore.setState({ isLeftPinned: false });
		const { result } = renderHook(useIsRightNavigationCollapsed);
		act(() => useSidebarsPinStore.getState().setLeftPinned(true));
		expect(result.current).toBe(true);

		act(() => useCatalogViewportWidthStore.getState().setWidth(1024));
		expect(result.current).toBe(false);
	});

	it("honors a collapsed left navigation before the viewport has been measured", () => {
		useSidebarsPinStore.setState({ isLeftPinned: false });
		const { result } = renderHook(useIsRightNavigationCollapsed);
		expect(result.current).toBe(true);
	});
});
