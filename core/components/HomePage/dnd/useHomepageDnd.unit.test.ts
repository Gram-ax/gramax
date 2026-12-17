import type { DragEndEvent, DragMoveEvent, DragOverEvent, DragStartEvent } from "@dnd-kit/core";
import { act, fireEvent, render as renderElement, renderHook, screen } from "@testing-library/react";
import { createElement } from "react";
import { selectHomeSections, useHomepageLayoutStore } from "../store/homepageLayoutStore";
import { catalogItem } from "../utils/homeLayoutBuilders";
import type { HomeItem, HomeSections } from "../utils/homeLayoutTypes";
import { useHomepageDnd } from "./useHomepageDnd";

jest.mock("../widgets/gridMetrics", () => ({
	readGridMetrics: () => ({ cols: 4, colWidth: 100, rowHeight: 45, gap: 10 }),
}));

/**
 * dnd-kit's sensors are its own machinery; this suite drives the drag callbacks directly. Items are placed against
 * the section grids on screen: rows of 100 × 100 places, 110 px apart, the "left" section at the top and "right"
 * 200 px below it. A box is the dragged card at `left`/`top`; `over` is what dnd-kit reports under it for merging.
 */
const CARD = 100;

const box = (activeId: string, left: number, top: number, overId?: string, overLeft = 0) =>
	({
		active: {
			id: activeId,
			rect: {
				current: {
					initial: { width: CARD, height: CARD },
					translated: { left, top, width: CARD, height: CARD },
				},
			},
		},
		over: overId ? { id: overId, rect: { left: overLeft, top: 0, width: CARD, height: CARD } } : null,
	}) as unknown as DragMoveEvent & DragOverEvent & DragEndEvent & DragStartEvent;

const mountGrid = (sectionId: string, top: number) => {
	const node = document.createElement("div");
	node.dataset.homeSection = sectionId;
	node.getBoundingClientRect = () => ({ left: 0, top, height: CARD }) as DOMRect;
	document.body.append(node);
};

const twoSections = (): HomeSections => [
	{ id: "left", items: [catalogItem("a"), catalogItem("b")] },
	{ id: "right", items: [catalogItem("c")] },
];

const withFolder = (): HomeSections => [
	{ id: "left", items: [{ type: "folder", id: "f", title: "F", items: ["x", "y"] }, catalogItem("a")] },
	{ id: "right", items: [catalogItem("c")] },
];

const seed = (sections: HomeSections) =>
	useHomepageLayoutStore.setState({
		activeView: "global",
		editScope: "global",
		views: { global: { sections }, personal: { sections: [] } },
		history: [],
		future: [],
	});

const storeSections = () => selectHomeSections(useHomepageLayoutStore.getState());

/** Layout as `[["a", "b"], ["c"]]`; folders and widgets show up as `[id]`. */
const layout = (sections: HomeSections) =>
	sections.map((section) => section.items.map((item) => (item.type === "catalog" ? item.name : `[${item.id}]`)));

const links = { a: {}, b: {}, c: {} } as unknown as Parameters<typeof useHomepageDnd>[1];

const render = (sections: HomeSections, favorites?: HTMLElement) =>
	renderHook(() => useHomepageDnd(sections, links, favorites ? { current: favorites } : undefined)).result;

const mockFavorites = () => {
	const element = document.createElement("div");
	element.getBoundingClientRect = () => ({ left: 0, right: 300, top: -150, bottom: -50 }) as DOMRect;
	return element;
};

type Dnd = ReturnType<typeof render>;

const dragStart = (dnd: Dnd, activeId: string, left = 0, top = 0) =>
	act(() => dnd.current.onDragStart(box(activeId, left, top)));

const dragMove = (dnd: Dnd, activeId: string, left: number, top: number, overId?: string, overLeft?: number) =>
	act(() => dnd.current.onDragMove(box(activeId, left, top, overId, overLeft)));

const dragEnd = (dnd: Dnd, activeId: string, left = 0, top = 0) =>
	act(() => dnd.current.onDragEnd(box(activeId, left, top)));

const wait = (ms: number) => act(() => void jest.advanceTimersByTime(ms));

beforeEach(() => {
	jest.useFakeTimers();
	seed(twoSections());
	mountGrid("left", 0);
	mountGrid("right", 200);
});

afterEach(() => {
	document.body.replaceChildren();
	jest.useRealTimers();
});

describe("placement", () => {
	test("dropping a regular catalog over favorites discards the previewed placement", () => {
		const dnd = render(twoSections(), mockFavorites());

		dragStart(dnd, "card:a");
		dragMove(dnd, "card:a", 110, 0);
		wait(200);
		expect(layout(dnd.current.dndSections)).toEqual([["b", "a"], ["c"]]);

		const collisionArgs = {
			active: { id: "card:a" },
			pointerCoordinates: { x: 150, y: -100 },
		} as Parameters<typeof dnd.current.collisionDetection>[0];
		expect(dnd.current.collisionDetection(collisionArgs)).toEqual([]);
		dragEnd(dnd, "card:a", 100, -150);

		expect(layout(storeSections())).toEqual([["a", "b"], ["c"]]);
		expect(layout(dnd.current.dndSections)).toEqual([["a", "b"], ["c"]]);
	});

	test("a catalog takes the place under its box only after the box has rested there", () => {
		const dnd = render(twoSections());

		dragStart(dnd, "card:a");
		dragMove(dnd, "card:a", 110, 0);
		wait(100);

		expect(layout(dnd.current.dndSections)).toEqual([["a", "b"], ["c"]]);

		wait(100);

		expect(layout(dnd.current.dndSections)).toEqual([["b", "a"], ["c"]]);
	});

	test("coming back before the pause leaves the grid alone", () => {
		const dnd = render(twoSections());

		dragStart(dnd, "card:a");
		dragMove(dnd, "card:a", 110, 0);
		wait(100);
		dragMove(dnd, "card:a", 0, 0);
		wait(300);

		expect(layout(dnd.current.dndSections)).toEqual([["a", "b"], ["c"]]);
	});

	test("moves a catalog into another section", () => {
		const dnd = render(twoSections());

		dragStart(dnd, "card:a");
		dragMove(dnd, "card:a", 110, 200);
		wait(200);

		expect(layout(dnd.current.dndSections)).toEqual([["b"], ["c", "a"]]);
	});

	test("a drop lands where the box is, even before the pause", () => {
		const dnd = render(twoSections());

		dragStart(dnd, "card:a");
		dragMove(dnd, "card:a", 110, 0);
		wait(20);
		dragEnd(dnd, "card:a");

		expect(layout(storeSections())).toEqual([["b", "a"], ["c"]]);
	});

	test("a dragged folder never merges, even over the center of a catalog", () => {
		seed(withFolder());
		const dnd = render(withFolder());

		dragStart(dnd, "folder:f");
		dragMove(dnd, "folder:f", 110, 0, "card:a", 110);
		wait(200);

		expect(dnd.current.dropIndicator).toBeNull();
		expect(layout(dnd.current.dndSections)).toEqual([["a", "[f]"], ["c"]]);
	});

	test("ignores a new sourceSections while a drag is running", () => {
		const { result, rerender } = renderHook(({ sections }) => useHomepageDnd(sections, links), {
			initialProps: { sections: twoSections() },
		});

		act(() => result.current.onDragStart(box("card:a", 0, 0)));
		act(() => result.current.onDragMove(box("card:a", 110, 0)));
		wait(200);
		act(() => rerender({ sections: twoSections() }));

		expect(layout(result.current.dndSections)).toEqual([["b", "a"], ["c"]]);

		act(() => result.current.onDragEnd(box("card:a", 110, 0)));

		expect(layout(storeSections())).toEqual([["b", "a"], ["c"]]);
	});

	test("does not touch the store when nothing was moved", () => {
		const dnd = render(twoSections());

		dragStart(dnd, "card:a");
		dragEnd(dnd, "card:a");

		expect(useHomepageLayoutStore.getState().history).toHaveLength(0);
		expect(layout(storeSections())).toEqual([["a", "b"], ["c"]]);
	});

	test("a cancelled drag restores the layout from the store", () => {
		const dnd = render(twoSections());

		dragStart(dnd, "card:a");
		dragMove(dnd, "card:a", 110, 0);
		wait(200);
		act(() => dnd.current.onDragCancel());
		wait(300);

		expect(layout(dnd.current.dndSections)).toEqual([["a", "b"], ["c"]]);
		expect(useHomepageLayoutStore.getState().history).toHaveLength(0);
	});
});

describe("merge", () => {
	test("raises the drop indicator over the center of another catalog and keeps the grid still", () => {
		const dnd = render(twoSections());

		dragStart(dnd, "card:a");
		dragMove(dnd, "card:a", 110, 0, "card:b", 110);
		wait(300);

		expect(dnd.current.dropIndicator).toEqual({ targetType: "card", targetId: "b" });
		expect(layout(dnd.current.dndSections)).toEqual([["a", "b"], ["c"]]);
	});

	test("merges the two catalogs into a folder on drop", () => {
		const dnd = render(twoSections());

		dragStart(dnd, "card:a");
		dragMove(dnd, "card:a", 110, 0, "card:b", 110);
		dragEnd(dnd, "card:a", 110, 0);

		// the folder takes the place of the merge target, so the target comes first
		const [left] = storeSections();
		expect(left.items).toHaveLength(1);
		expect(left.items[0]).toMatchObject({ type: "folder", title: "b & a", items: ["b", "a"] });
	});

	test("reaching a merge band before the pause cancels the waiting move", () => {
		const dnd = render(twoSections());

		dragStart(dnd, "card:a");
		dragMove(dnd, "card:a", 150, 40);
		wait(100);
		dragMove(dnd, "card:a", 110, 0, "card:b", 110);
		wait(300);

		expect(dnd.current.dropIndicator).toEqual({ targetType: "card", targetId: "b" });
		expect(layout(dnd.current.dndSections)).toEqual([["a", "b"], ["c"]]);
	});

	test("leaving the merge band drops the indicator, and the grid makes room after the pause", () => {
		const dnd = render(twoSections());

		dragStart(dnd, "card:a");
		dragMove(dnd, "card:a", 110, 0, "card:b", 110);
		dragMove(dnd, "card:a", 170, 40, "card:b", 110);

		expect(dnd.current.dropIndicator).toBeNull();

		wait(200);

		expect(layout(dnd.current.dndSections)).toEqual([["b", "a"], ["c"]]);
	});
});

test("a catalog without a link keeps its place in the order but takes none on screen", () => {
	const withHidden = (): HomeSections => [
		{ id: "left", items: [catalogItem("a"), catalogItem("gone"), catalogItem("b")] },
		{ id: "right", items: [catalogItem("c")] },
	];
	seed(withHidden());
	const dnd = render(withHidden());

	dragStart(dnd, "card:a");
	dragMove(dnd, "card:a", 110, 0);
	wait(200);

	expect(layout(dnd.current.dndSections)).toEqual([["gone", "b", "a"], ["c"]]);
});

test("keeps a section reorder when the pointer crosses into favorites before drop", () => {
	const dnd = render(twoSections(), mockFavorites());
	const sectionId = "group:right";
	const targetId = "group:left";
	dragStart(dnd, sectionId);
	act(() => dnd.current.onDragOver(box(sectionId, 0, 0, targetId)));
	expect(dnd.current.dndSections.map((section) => section.id)).toEqual(["right", "left"]);

	const targetRect = { left: 0, right: 300, top: 0, bottom: 100, width: 300, height: 100 };
	const collisionArgs = {
		active: { id: sectionId },
		pointerCoordinates: { x: 150, y: -51 },
		collisionRect: targetRect,
		droppableContainers: [{ id: targetId }],
		droppableRects: new Map([[targetId, targetRect]]),
	} as Parameters<typeof dnd.current.collisionDetection>[0];
	dnd.current.collisionDetection(collisionArgs);
	dragEnd(dnd, sectionId);

	expect(storeSections().map((section) => section.id)).toEqual(["right", "left"]);
});

describe("widget", () => {
	const group = {
		type: "widget",
		id: "w",
		widget: "content",
		w: 1,
		h: 2,
		props: { title: "", document: { type: "doc", content: [] } },
	} as HomeItem;
	const withWidget = (): HomeSections => [{ id: "left", items: [catalogItem("a"), catalogItem("b"), group] }];

	beforeEach(() => seed(withWidget()));

	test("never raises a merge, and takes the place under its box after the pause", () => {
		const dnd = render(withWidget());

		dragStart(dnd, "widget:w", 220, 0);
		dragMove(dnd, "widget:w", 0, 0, "card:a", 0);
		wait(200);

		expect(dnd.current.dropIndicator).toBeNull();
		expect(layout(dnd.current.dndSections)).toEqual([["[w]", "a", "b"]]);
	});

	test("a drop lands where the box is", () => {
		const dnd = render(withWidget());

		dragStart(dnd, "widget:w", 220, 0);
		dragMove(dnd, "widget:w", 0, 0);
		wait(20);
		dragEnd(dnd, "widget:w");

		expect(layout(storeSections())).toEqual([["[w]", "a", "b"]]);
	});
});

describe("editing a widget", () => {
	const titled = (): HomeSections => [
		{
			id: "left",
			items: [
				{
					type: "widget",
					id: "w",
					widget: "content",
					w: 1,
					h: 2,
					props: { title: "hello", document: { type: "doc", content: [] } },
				},
			],
		},
	];

	const TitleField = () => {
		const { dndSections } = useHomepageDnd(useHomepageLayoutStore(selectHomeSections), links);
		const widget = dndSections[0].items[0] as Extract<HomeItem, { type: "widget"; widget: "content" }>;
		return createElement("input", {
			"aria-label": "Title",
			onChange: (event: { target: { value: string } }) =>
				useHomepageLayoutStore
					.getState()
					.updateWidget("w", { widget: "content", props: { title: event.target.value } }),
			value: widget.props.title,
		});
	};

	const setFieldValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;

	test("a letter typed in the middle of a field keeps the caret after it", () => {
		seed(titled());
		renderElement(createElement(TitleField));
		const field = screen.getByRole("textbox", { name: "Title" }) as HTMLInputElement;

		setFieldValue.call(field, "heXllo");
		field.setSelectionRange(3, 3);
		fireEvent.input(field);

		expect(field.value).toBe("heXllo");
		expect(field.selectionStart).toBe(3);
	});
});
