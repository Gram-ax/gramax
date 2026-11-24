import { renderHook } from "@testing-library/react";
import { useVirtualList } from "./useVirtualList";

const items = ["first", "second"];
const getItemKey = (item: string) => item;

describe("useVirtualList", () => {
	it("keeps an equivalent size callback from triggering recursive measurements", () => {
		const scrollElement = document.createElement("div");
		const getScrollElement = () => scrollElement;
		const { result, rerender } = renderHook(
			({ size }) =>
				useVirtualList({
					items,
					getItemKey,
					getScrollElement,
					estimateSize: () => size,
				}),
			{ initialProps: { size: 30 } },
		);

		expect(result.current.virtualizer.getTotalSize()).toBe(60);
		rerender({ size: 30 });
		expect(result.current.virtualizer.getTotalSize()).toBe(60);
		rerender({ size: 45 });
		expect(result.current.virtualizer.getTotalSize()).toBe(90);
	});
});
