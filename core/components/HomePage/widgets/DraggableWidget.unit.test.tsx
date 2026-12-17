import { DndContext } from "@dnd-kit/core";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { createElement } from "react";
import { useHomeDndOptions } from "../dnd/sensors";
import { useHomepageLayoutStore } from "../store/homepageLayoutStore";
import { type HomeWidget, UNCATEGORIZED_ID } from "../utils/homeLayoutTypes";
import DraggableWidget from "./DraggableWidget";

let mockEditMode = true;

jest.mock("../HomeGroupContext", () => ({
	useHomeGroup: () => ({ editMode: mockEditMode }),
}));
jest.mock("./useHomeGridColumns", () => ({
	useHomeGridColumns: () => ({ cols: 4, isNarrow: true }),
}));
jest.mock("./toolbar/WidgetToolbar", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest's ESM interop flag has this fixed name.
	__esModule: true,
	default: () => require("react").createElement("div", { role: "toolbar" }),
}));
jest.mock("./WidgetContent", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest's ESM interop flag has this fixed name.
	__esModule: true,
	default: () => require("react").createElement("iframe", { title: "widget content" }),
}));

const widget = {
	type: "widget",
	id: "w",
	widget: "html",
	w: 2,
	h: 2,
	props: { html: "" },
} as unknown as HomeWidget;

const contentWidget = {
	...widget,
	widget: "content",
	props: { document: { type: "doc", content: [{ type: "paragraph" }] } },
} as HomeWidget;

const pointerEvent = (type: "pointerdown" | "pointermove" | "pointerup", clientX: number, clientY: number) =>
	Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX, clientY }), {
		isPrimary: true,
	});

const dragByPointer = async (target: Element) => {
	fireEvent(target, pointerEvent("pointerdown", 10, 10));
	fireEvent(document, pointerEvent("pointermove", 30, 10));
	fireEvent(document, pointerEvent("pointerup", 30, 10));
	// AbstractPointerSensor detaches its post-drag document click blocker on a 50 ms timer.
	await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
};

const DraggableWithHomeSensors = ({ item, onDragStart }: { item: HomeWidget; onDragStart: jest.Mock }) => {
	const { sensors } = useHomeDndOptions();
	return createElement(
		TooltipProvider,
		null,
		createElement(
			DndContext,
			{ onDragStart, sensors },
			createElement(DraggableWidget, { widget: item, place: {}, isDrawn: () => true }),
		),
	);
};

const draggableWidget = (item: HomeWidget = widget, onDragStart = jest.fn()) =>
	createElement(
		TooltipProvider,
		null,
		createElement(
			DndContext,
			{ onDragStart },
			createElement(DraggableWidget, { widget: item, place: {}, isDrawn: () => true }),
		),
	);

const seedStore = (item: HomeWidget = widget) =>
	useHomepageLayoutStore.setState({
		activeView: "global",
		editScope: "global",
		views: { global: { sections: [{ id: UNCATEGORIZED_ID, items: [item] }] }, personal: { sections: [] } },
		history: [],
		future: [],
		selectedWidget: null,
	} as never);

const card = () => screen.getByTitle("widget content").closest("[data-widget-id]");

describe("DraggableWidget", () => {
	test("a text block starts keyboard dragging from the whole card without a separate handle", () => {
		const content = {
			...widget,
			widget: "content",
			props: { document: { type: "doc", content: [{ type: "paragraph" }] } },
		} as HomeWidget;
		const onDragStart = jest.fn();
		const { rerender } = render(draggableWidget(content, onDragStart));
		const handle = card() as HTMLElement;
		expect(screen.getAllByRole("button")).toHaveLength(2);
		handle.focus();
		fireEvent.keyDown(handle, { key: " ", code: "Space" });
		expect(onDragStart).toHaveBeenCalledTimes(1);
		fireEvent.keyDown(handle, { key: "Escape", code: "Escape" });

		mockEditMode = false;
		rerender(draggableWidget(content));
		expect(screen.queryByRole("button")).toBeNull();
	});

	beforeEach(() => {
		mockEditMode = true;
		seedStore();
	});

	test("the widget content keeps its node when edit mode toggles", () => {
		const { rerender } = render(draggableWidget());
		const frame = screen.getByTitle("widget content");

		mockEditMode = false;
		rerender(draggableWidget());
		expect(screen.getByTitle("widget content")).toBe(frame);

		mockEditMode = true;
		rerender(draggableWidget());
		expect(screen.getByTitle("widget content")).toBe(frame);
	});

	test("is a drag handle with a resize corner only in edit mode", () => {
		const { rerender } = render(draggableWidget());
		expect(screen.getByRole("button", { name: "Drag to resize" })).toBeTruthy();
		expect(screen.getAllByRole("button")).toHaveLength(2);

		mockEditMode = false;
		rerender(draggableWidget());
		expect(screen.queryByRole("button")).toBeNull();
	});

	test("a click on the card selects the widget and brings up its toolbar", () => {
		render(draggableWidget());
		expect(screen.queryByRole("toolbar")).toBeNull();

		fireEvent.click(card());

		expect(useHomepageLayoutStore.getState().selectedWidget?.id).toBe("w");
		expect(screen.getByRole("toolbar")).toBeTruthy();
	});

	describe("a widget of the shared view in the personal view", () => {
		const shared = { ...widget, shared: true } as HomeWidget;

		beforeEach(() => seedStore(shared));

		test("has a badge instead of a resize corner", () => {
			render(draggableWidget(shared));

			expect(screen.getByRole("button", { name: "Added by an administrator" })).toBeTruthy();
			expect(screen.queryByRole("button", { name: "Drag to resize" })).toBeNull();
		});

		test("a click selects nothing and brings up no toolbar", () => {
			render(draggableWidget(shared));

			fireEvent.click(card());

			expect(useHomepageLayoutStore.getState().selectedWidget).toBeNull();
			expect(screen.queryByRole("toolbar")).toBeNull();
		});

		test("is covered so its links and frame take no pointer", () => {
			const { container } = render(draggableWidget(shared));

			expect(container.querySelector("[data-shared-widget-cover]")).not.toBeNull();
		});

		test("looks as any widget out of edit mode", () => {
			mockEditMode = false;
			const { container } = render(draggableWidget(shared));

			expect(screen.queryByRole("button")).toBeNull();
			expect(container.querySelector("[data-shared-widget-cover]")).toBeNull();
		});
	});

	test("out of edit mode a click selects nothing", () => {
		mockEditMode = false;
		render(draggableWidget());

		fireEvent.click(card());

		expect(useHomepageLayoutStore.getState().selectedWidget).toBeNull();
	});

	test("disables dragging while a text widget is selected and re-enables it on deselect", async () => {
		seedStore(contentWidget);
		const onDragStart = jest.fn();
		render(createElement(DraggableWithHomeSensors, { item: contentWidget, onDragStart }));
		const handle = card() as HTMLElement;

		expect(handle.className).toContain("cursor-grab");
		expect(handle.className).toContain("touch-none");
		await dragByPointer(handle);
		expect(onDragStart).toHaveBeenCalledTimes(1);

		onDragStart.mockClear();
		fireEvent.click(handle);
		expect(useHomepageLayoutStore.getState().selectedWidget?.id).toBe("w");

		await dragByPointer(handle);
		fireEvent.keyDown(handle, { key: " ", code: "Space" });
		expect(onDragStart).not.toHaveBeenCalled();
		expect(handle.className).not.toContain("cursor-grab");
		expect(handle.className).not.toContain("touch-none");
		expect(handle.getAttribute("role")).toBeNull();

		const nativeDrag = new Event("dragstart", { bubbles: true, cancelable: true });
		fireEvent(screen.getByTitle("widget content"), nativeDrag);
		expect(nativeDrag.defaultPrevented).toBe(false);

		act(() => useHomepageLayoutStore.getState().deselectWidget());
		expect(handle.className).toContain("cursor-grab");
		expect(handle.className).toContain("touch-none");
		await dragByPointer(handle);
		expect(onDragStart).toHaveBeenCalledTimes(1);
	});

	test("keeps a selected HTML widget draggable", async () => {
		seedStore(widget);
		const onDragStart = jest.fn();
		render(createElement(DraggableWithHomeSensors, { item: widget, onDragStart }));
		const handle = card() as HTMLElement;

		fireEvent.click(handle);
		expect(useHomepageLayoutStore.getState().selectedWidget?.id).toBe("w");
		expect(handle.className).toContain("cursor-grab");
		expect(handle.className).toContain("touch-none");

		await dragByPointer(handle);
		expect(onDragStart).toHaveBeenCalledTimes(1);
	});
});

describe("widget resizing through react-resizable", () => {
	beforeEach(() => {
		mockEditMode = true;
		seedStore();
		jest.useFakeTimers();
	});
	afterEach(() => {
		jest.runOnlyPendingTimers();
		jest.useRealTimers();
	});
	const setup = (item = widget, cols = 4) => {
		seedStore(item);
		const onDragStart = jest.fn();
		const view = render(
			createElement(
				"div",
				{
					className: "group-content",
					style: {
						gridTemplateColumns: Array(cols).fill("100px").join(" "),
						gridAutoRows: "50px",
						columnGap: "10px",
					},
				},
				draggableWidget(item, onDragStart),
			),
		);
		Object.defineProperty(view.container.firstChild, "clientWidth", { value: cols * 110 - 10 });
		return { ...view, onDragStart, handle: () => screen.getByRole("button", { name: "Drag to resize" }) };
	};
	const size = () => {
		const item = useHomepageLayoutStore.getState().views.global.sections[0].items[0] as HomeWidget;
		return [item.w, item.h];
	};
	const frame = () => act(() => jest.advanceTimersByTime(20));
	test("snaps to grid, includes the release position, and records one undo step", () => {
		const view = setup();
		fireEvent.pointerDown(view.handle(), { clientX: 100, clientY: 100 });
		fireEvent.mouseDown(view.handle(), { clientX: 100, clientY: 100, button: 0 });
		fireEvent.mouseMove(document, { clientX: 210, clientY: 220 });
		frame();
		expect(size()).toEqual([3, 4]);
		fireEvent.mouseUp(document, { clientX: 320, clientY: 220 });
		expect(size()).toEqual([4, 4]);
		expect(useHomepageLayoutStore.getState().widgetResize).toBeNull();
		expect(useHomepageLayoutStore.getState().history).toHaveLength(1);
		expect(view.onDragStart).not.toHaveBeenCalled();
		act(() => jest.advanceTimersByTime(150));
		expect((card() as HTMLElement).style.width).toBe("");
	});
	test("can grow to full width at the window's right edge", () => {
		const view = setup();
		const x = window.innerWidth - 8;
		fireEvent.mouseDown(view.handle(), { clientX: x, clientY: 100, button: 0 });
		fireEvent.mouseMove(document, { clientX: x + 8, clientY: 100 });
		frame();
		fireEvent.mouseUp(document, { clientX: x + 8, clientY: 100 });
		expect(size()).toEqual([4, 2]);
	});
	test("vertical resizing on a narrow screen keeps the stored wide size", () => {
		const view = setup({ ...widget, w: 4 }, 2);
		fireEvent.mouseDown(view.handle(), { clientX: 100, clientY: 100, button: 0 });
		fireEvent.mouseMove(document, { clientX: 100, clientY: 220 });
		frame();
		fireEvent.mouseUp(document, { clientX: 100, clientY: 220 });
		expect(size()).toEqual([4, 4]);
	});
	test("cancellation releases listeners and keeps the content node alive", () => {
		const view = setup();
		const iframe = screen.getByTitle("widget content");
		fireEvent.mouseDown(view.handle(), { clientX: 100, clientY: 100, button: 0 });
		fireEvent.mouseMove(document, { clientX: 210, clientY: 100 });
		frame();
		fireEvent.pointerCancel(view.handle());
		expect(useHomepageLayoutStore.getState().widgetResize).toBeNull();
		fireEvent.mouseMove(document, { clientX: 320, clientY: 220 });
		frame();
		expect(size()).toEqual([3, 2]);
		expect(screen.getByTitle("widget content")).toBe(iframe);
		fireEvent.mouseDown(view.handle(), { clientX: 100, clientY: 100, button: 0 });
		fireEvent.mouseUp(document, { clientX: -10, clientY: 100 });
		expect(size()).toEqual([1, 2]);
		expect(useHomepageLayoutStore.getState().widgetResize).toBeNull();
	});
	test("touch cancellation allows a new resize without remounting the content", () => {
		const view = setup();
		const iframe = screen.getByTitle("widget content");
		const touch = (x: number, y: number) => ({ identifier: 7, target: view.handle(), clientX: x, clientY: y });
		fireEvent.touchStart(view.handle(), { targetTouches: [touch(100, 100)], touches: [touch(100, 100)] });
		fireEvent.touchMove(document, { touches: [touch(210, 100)], changedTouches: [touch(210, 100)] });
		frame();
		expect(size()).toEqual([3, 2]);
		fireEvent.touchCancel(view.handle(), { changedTouches: [touch(210, 100)], touches: [] });
		expect(useHomepageLayoutStore.getState().widgetResize).toBeNull();
		expect(screen.getByTitle("widget content")).toBe(iframe);
		fireEvent.touchStart(view.handle(), { targetTouches: [touch(100, 100)], touches: [touch(100, 100)] });
		fireEvent.touchEnd(document, { changedTouches: [touch(100, 220)], touches: [] });
		expect(size()[1]).toBe(4);
		expect(useHomepageLayoutStore.getState().widgetResize).toBeNull();
	});
	test("can shrink a card to one column and half a row", () => {
		const view = setup();
		fireEvent.mouseDown(view.handle(), { clientX: 200, clientY: 200, button: 0 });
		fireEvent.mouseUp(document, { clientX: 90, clientY: 140 });
		expect(size()).toEqual([1, 1]);
	});
	test("unmount during resizing ends the session", () => {
		const view = setup();
		fireEvent.mouseDown(view.handle(), { clientX: 100, clientY: 100, button: 0 });
		view.unmount();
		expect(useHomepageLayoutStore.getState().widgetResize).toBeNull();
		fireEvent.mouseMove(document, { clientX: 400, clientY: 400 });
		frame();
		expect(size()).toEqual([2, 2]);
	});
});
