import { act, renderHook } from "@testing-library/react";
import useFragmentSelectionBounds from "./useFragmentSelectionBounds";

describe("fragment selection bounds", () => {
	const originalResizeObserver = global.ResizeObserver;
	let resize: ResizeObserverCallback;
	let frames: FrameRequestCallback[];
	let root: HTMLDivElement;
	let fragment: HTMLElement;
	let wide: HTMLElement;
	const disconnect = jest.fn();

	beforeEach(() => {
		disconnect.mockClear();
		frames = [];
		global.ResizeObserver = class {
			constructor(callback: ResizeObserverCallback) {
				resize = callback;
			}
			observe() {}
			unobserve() {}
			disconnect = disconnect;
		};
		jest.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => frames.push(callback));
		jest.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {
			frames = [];
		});
		root = document.createElement("div");
		root.innerHTML =
			'<div data-component="fragment"><div class="width-wrapper-container"><div class="width-wrapper"></div></div></div>';
		fragment = root.firstElementChild as HTMLElement;
		wide = fragment.querySelector(".width-wrapper");
		jest.spyOn(fragment, "getBoundingClientRect").mockReturnValue({ left: 300, right: 900 } as DOMRect);
		jest.spyOn(wide, "getBoundingClientRect").mockReturnValue({ left: 100, right: 1100 } as DOMRect);
	});

	afterEach(() => {
		jest.restoreAllMocks();
		global.ResizeObserver = originalResizeObserver;
	});

	const bounds = () => [
		fragment.style.getPropertyValue("--fragment-selection-left"),
		fragment.style.getPropertyValue("--fragment-selection-right"),
	];
	const notifyResize = () => act(() => resize([], {} as ResizeObserver));
	const flush = () =>
		act(() => {
			const pending = frames;
			frames = [];
			pending.forEach((callback) => callback(0));
		});

	it("encloses the visible table viewport without following the scrolled table", () => {
		wide.innerHTML = "<table></table>";
		const tableRect = jest.spyOn(wide.firstElementChild, "getBoundingClientRect");
		const view = renderHook(() => useFragmentSelectionBounds({ current: root }, true, "content"));
		expect(bounds()).toEqual(["-200px", "-200px"]);
		expect(tableRect).not.toHaveBeenCalled();
		view.unmount();
	});

	it("keeps text inside the frame when a table is narrow and updates after resizing", () => {
		const view = renderHook(() => useFragmentSelectionBounds({ current: root }, true, "content"));
		jest.mocked(wide.getBoundingClientRect).mockReturnValue({ left: 300, right: 500 } as DOMRect);
		notifyResize();
		notifyResize();
		expect(frames).toHaveLength(1);
		flush();
		expect(bounds()).toEqual(["0px", "0px"]);
		view.unmount();
	});

	it("removes the expanded frame and pending measurements when deselected", () => {
		const ref = { current: root };
		const view = renderHook(({ selected }) => useFragmentSelectionBounds(ref, selected, "content"), {
			initialProps: { selected: true },
		});
		notifyResize();
		view.rerender({ selected: false });
		expect(bounds()).toEqual(["", ""]);
		expect(frames).toHaveLength(0);
		expect(disconnect).toHaveBeenCalledTimes(1);
		view.unmount();
	});
});
