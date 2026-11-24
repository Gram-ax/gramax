import { renderHook } from "@testing-library/react";
import { useSearchableMenu } from "./useSearchableMenu";

const focusOutside = () => new CustomEvent("dismissableLayer.focusOutside", { cancelable: true });

const hovered = (isHovered: boolean) => {
	const content = document.createElement("div");
	content.matches = (selector: string) => selector === ":hover" && isHovered;
	return content;
};

describe("a searchable submenu that focus leaves", () => {
	test("stays open while the pointer is on it", () => {
		const { result } = renderHook(() => useSearchableMenu());
		result.current.contentRef.current = hovered(true);
		const event = focusOutside();

		result.current.handleFocusOutside(event);

		expect(event.defaultPrevented).toBe(true);
	});

	test("closes as before once the pointer is elsewhere", () => {
		const { result } = renderHook(() => useSearchableMenu());
		result.current.contentRef.current = hovered(false);
		const event = focusOutside();

		result.current.handleFocusOutside(event);

		expect(event.defaultPrevented).toBe(false);
	});
});
