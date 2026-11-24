import { act, renderHook } from "@testing-library/react";
import type { HomeLayoutEditScope } from "../utils/homeLayoutTypes";
import { HOME_LAYOUT_EDIT_BAR_ANIMATION_DURATION, useHomeLayoutEditBarPresence } from "./useHomeLayoutEditBarPresence";

describe("useHomeLayoutEditBarPresence", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	const renderPresence = (editScope: HomeLayoutEditScope | null) =>
		renderHook(({ editScope }) => useHomeLayoutEditBarPresence(editScope), {
			initialProps: { editScope },
		});

	test("keeps the last scope while the bar animates out", () => {
		const { result, rerender } = renderPresence("personal");

		rerender({ editScope: null });
		expect(result.current).toEqual({ scope: "personal", presenceState: "closed" });

		act(() => jest.advanceTimersByTime(HOME_LAYOUT_EDIT_BAR_ANIMATION_DURATION));
		expect(result.current.scope).toBeNull();
	});

	test("shows the new scope when editing starts again", () => {
		const { result, rerender } = renderPresence("personal");

		rerender({ editScope: null });
		act(() => jest.advanceTimersByTime(HOME_LAYOUT_EDIT_BAR_ANIMATION_DURATION));
		rerender({ editScope: "global" });

		expect(result.current).toEqual({ scope: "global", presenceState: "open" });
	});
});
