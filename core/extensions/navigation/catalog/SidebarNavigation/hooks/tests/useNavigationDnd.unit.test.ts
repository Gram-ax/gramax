import type { DragMoveEvent, DragStartEvent } from "@dnd-kit/core";
import { act, renderHook } from "@testing-library/react";
import type { RefObject } from "react";
import { navigationTreeStore } from "../../store/navigationTreeStore";
import { beforeItemSlotId } from "../../utils/beforeItemSlot";
import { AUTO_EXPAND_DELAY_MS, DROP_AFTER_ZONE_PX, SIDEBAR_MENU_SUB_INDENT } from "../../utils/constants";
import { DropMode } from "../../utils/dropMode";
import { firstSlotId, lastSlotId } from "../../utils/groupSlotId";
import { useNavigationDnd } from "../useNavigationDnd";
import { link, resetNavigationTreeStore, seedTree } from "./navigationTreeStoreTestUtils";

// The sensors are dnd-kit's own machinery; this suite drives the drag callbacks directly instead.
jest.mock("@dnd-kit/core", () => ({
	PointerSensor: jest.fn(),
	useSensor: jest.fn(() => ({})),
	useSensors: jest.fn((...sensors) => sensors),
}));

const CONTAINER_BOTTOM = 400;
const ROW_TOP = 100;
const ROW_HEIGHT = 40;

const containerRef = () => {
	const el = document.createElement("div");
	el.getBoundingClientRect = () => ({ bottom: CONTAINER_BOTTOM }) as DOMRect;
	return { current: el } as RefObject<HTMLDivElement>;
};

const overRow = (id: string) => ({ id, rect: { top: ROW_TOP, height: ROW_HEIGHT } });

/** dnd-kit reports the pointer through a window listener, not the event — the hook reads it from there. */
const movePointerTo = (clientY: number) =>
	act(() => {
		const event = new Event("pointermove") as PointerEvent;
		Object.assign(event, { clientY });
		window.dispatchEvent(event);
	});

const onDrop = jest.fn();

const render = () => {
	const { result } = renderHook(() => useNavigationDnd(containerRef()));
	return result;
};

const dragMove = (result: ReturnType<typeof render>, active: string, over: ReturnType<typeof overRow> | null) => {
	if (navigationTreeStore.getState().draggedIds[0] !== active)
		act(() => navigationTreeStore.getState().setDragging(active));
	act(() => result.current.onDragMove({ active: { id: active }, over } as unknown as DragMoveEvent));
};

const dragEnd = (result: ReturnType<typeof render>) => act(() => result.current.onDragEnd());

const store = () => navigationTreeStore.getState();

/**
 * group (root)
 *  ├─ folder
 *  │   └─ child
 *  └─ leaf
 */
const seedGroup = () => seedTree([link("group", [link("folder", [link("child")]), link("leaf")])]);

beforeEach(() => {
	jest.useFakeTimers();
	jest.clearAllMocks();
	resetNavigationTreeStore();
	seedGroup();
	store().setOnDrop(onDrop);
});

afterEach(() => {
	jest.useRealTimers();
});

describe("onDragStart", () => {
	test("marks the item as being dragged", () => {
		const result = render();

		act(() => result.current.onDragStart({ active: { id: "leaf" } } as unknown as DragStartEvent));

		expect(store().draggedIds).toEqual(["leaf"]);
	});
});

describe("onDragMove over an item", () => {
	test("the explicit boundary above an item resolves to that item", () => {
		const result = render();

		dragMove(result, "leaf", overRow(beforeItemSlotId("folder")));

		expect(store().dragTarget).toEqual({ anchorId: "folder", parentId: "group", mode: DropMode.Before });
	});

	test("the top strip of a row means `before`, and carries the anchor's parent", () => {
		const result = render();
		movePointerTo(ROW_TOP + 1);

		dragMove(result, "leaf", overRow("folder"));

		expect(store().dragTarget).toEqual({ anchorId: "folder", parentId: "group", mode: DropMode.Before });
	});

	test("uses the live pointer coordinate when the drag delta is offset", () => {
		const result = render();
		movePointerTo(ROW_TOP + 20);
		const activatorEvent = Object.assign(new Event("pointerdown"), { clientY: ROW_TOP });
		act(() => store().setDragging("leaf"));

		act(() =>
			result.current.onDragMove({
				active: { id: "leaf" },
				activatorEvent,
				delta: { x: 0, y: 1 },
				over: overRow("folder"),
			} as unknown as DragMoveEvent),
		);

		expect(store().dragTarget).toEqual({ anchorId: "folder", parentId: null, mode: DropMode.Into });
	});

	test("falls back to the drag event coordinate before the first pointer move", () => {
		const result = render();
		const activatorEvent = Object.assign(new Event("pointerdown"), { clientY: ROW_TOP });
		act(() => store().setDragging("leaf"));

		act(() =>
			result.current.onDragMove({
				active: { id: "leaf" },
				activatorEvent,
				delta: { x: 0, y: 1 },
				over: overRow("folder"),
			} as unknown as DragMoveEvent),
		);

		expect(store().dragTarget).toEqual({ anchorId: "folder", parentId: "group", mode: DropMode.Before });
	});

	test("`before` stays on the row the pointer is over, never on the row above it", () => {
		// the line is drawn on the anchor's own top edge, so moving the anchor to the previous sibling would put
		// it at the end of that row instead — a different place on screen for the same gesture
		const result = render();

		dragMove(result, "child", overRow(beforeItemSlotId("leaf")));

		expect(store().dragTarget).toEqual({ anchorId: "leaf", parentId: "group", mode: DropMode.Before });
	});

	test("the top strip of a row resolves the same way as its boundary zone", () => {
		const result = render();
		movePointerTo(ROW_TOP + 1);

		dragMove(result, "child", overRow("leaf"));

		expect(store().dragTarget).toEqual({ anchorId: "leaf", parentId: "group", mode: DropMode.Before });
	});

	test("the middle of a row means `into`", () => {
		const result = render();
		movePointerTo(ROW_TOP + 5);

		dragMove(result, "leaf", overRow("folder"));

		expect(store().dragTarget).toEqual({ anchorId: "folder", parentId: null, mode: DropMode.Into });
	});

	test("the bottom strip of a row means `after`, and carries the anchor's parent", () => {
		const result = render();
		movePointerTo(ROW_TOP + ROW_HEIGHT - DROP_AFTER_ZONE_PX);

		dragMove(result, "leaf", overRow("folder"));

		expect(store().dragTarget).toEqual({ anchorId: "folder", parentId: "group", mode: DropMode.After });
	});

	test("the bottom strip of an expanded container reads as `into`, not `after`", () => {
		// its row ends right above its own children, so an `after` line there would be drawn between the row and
		// its content while meaning "after the whole subtree"
		const result = render();
		act(() => store().toggleExpanded("folder", true));
		movePointerTo(ROW_TOP + ROW_HEIGHT - DROP_AFTER_ZONE_PX);

		dragMove(result, "leaf", overRow("folder"));

		expect(store().dragTarget).toEqual({ anchorId: "folder", parentId: null, mode: DropMode.Into });
	});

	test("the middle of an expanded container still means `into`", () => {
		const result = render();
		act(() => store().toggleExpanded("folder", true));
		movePointerTo(ROW_TOP + 5);

		dragMove(result, "leaf", overRow("folder"));

		expect(store().dragTarget).toEqual({ anchorId: "folder", parentId: null, mode: DropMode.Into });
	});

	test("the bottom strip of an expanded childless item still means `after`", () => {
		const result = render();
		act(() => store().toggleExpanded("leaf", true));
		movePointerTo(ROW_TOP + ROW_HEIGHT - DROP_AFTER_ZONE_PX);

		dragMove(result, "child", overRow("leaf"));

		expect(store().dragTarget).toEqual({ anchorId: "leaf", parentId: "group", mode: DropMode.After });
	});

	test("dropping onto itself is rejected", () => {
		const result = render();
		movePointerTo(ROW_TOP + 5);

		dragMove(result, "folder", overRow("folder"));

		expect(store().dragTarget).toBeNull();
	});

	test("dropping a folder into its own descendant is rejected", () => {
		const result = render();
		movePointerTo(ROW_TOP + 5);

		dragMove(result, "folder", overRow("child"));

		expect(store().dragTarget).toBeNull();
	});
});

describe("onDragMove auto-expand", () => {
	test("hovering `into` a collapsed folder with children expands it after the delay", () => {
		const result = render();
		movePointerTo(ROW_TOP + 5);

		dragMove(result, "leaf", overRow("folder"));
		expect(store().expanded.has("folder")).toBe(false);

		act(() => jest.advanceTimersByTime(AUTO_EXPAND_DELAY_MS));

		expect(store().expanded.has("folder")).toBe(true);
	});

	test("leaving the folder before the delay elapses cancels the expand", () => {
		const result = render();
		movePointerTo(ROW_TOP + 5);
		dragMove(result, "leaf", overRow("folder"));

		act(() => jest.advanceTimersByTime(AUTO_EXPAND_DELAY_MS - 1));
		dragMove(result, "leaf", null);
		act(() => jest.advanceTimersByTime(AUTO_EXPAND_DELAY_MS));

		expect(store().expanded.has("folder")).toBe(false);
	});

	test("staying on the same folder does not restart the timer", () => {
		const result = render();
		movePointerTo(ROW_TOP + 5);

		dragMove(result, "leaf", overRow("folder"));
		act(() => jest.advanceTimersByTime(AUTO_EXPAND_DELAY_MS - 10));
		// a re-fired move on the same target must not push the expand another full delay out
		dragMove(result, "leaf", overRow("folder"));
		act(() => jest.advanceTimersByTime(10));

		expect(store().expanded.has("folder")).toBe(true);
	});

	test("an `after` hover never expands", () => {
		const result = render();
		movePointerTo(ROW_TOP + ROW_HEIGHT - DROP_AFTER_ZONE_PX);

		dragMove(result, "leaf", overRow("folder"));
		act(() => jest.advanceTimersByTime(AUTO_EXPAND_DELAY_MS));

		expect(store().expanded.has("folder")).toBe(false);
	});

	test("a childless item never expands", () => {
		const result = render();
		movePointerTo(ROW_TOP + 5);

		dragMove(result, "folder", overRow("leaf"));
		act(() => jest.advanceTimersByTime(AUTO_EXPAND_DELAY_MS));

		expect(store().expanded.has("leaf")).toBe(false);
	});

	test("an already open folder is left alone", () => {
		const result = render();
		act(() => store().toggleExpanded("folder", true));
		const onToggle = jest.fn();
		store().setOnToggle(onToggle);
		movePointerTo(ROW_TOP + 5);

		dragMove(result, "leaf", overRow("folder"));
		act(() => jest.advanceTimersByTime(AUTO_EXPAND_DELAY_MS));

		expect(onToggle).not.toHaveBeenCalled();
	});
});

describe("onDragMove over a group slot", () => {
	test("the first slot targets the top of the group", () => {
		const result = render();

		dragMove(result, "leaf", overRow(firstSlotId("group")));

		expect(store().dragTarget).toEqual({
			anchorId: firstSlotId("group"),
			parentId: "group",
			mode: DropMode.FirstChild,
		});
	});

	test("the last slot targets the bottom of the group", () => {
		const result = render();

		dragMove(result, "leaf", overRow(lastSlotId("group")));

		expect(store().dragTarget).toEqual({
			anchorId: lastSlotId("group"),
			parentId: "group",
			mode: DropMode.LastChild,
		});
	});

	test("a slot of the dragged item's own group is rejected", () => {
		const result = render();

		dragMove(result, "group", overRow(firstSlotId("group")));

		expect(store().dragTarget).toBeNull();
	});

	test("hovering a slot cancels a pending auto-expand", () => {
		const result = render();
		movePointerTo(ROW_TOP + 5);
		dragMove(result, "leaf", overRow("folder"));

		dragMove(result, "leaf", overRow(lastSlotId("group")));
		act(() => jest.advanceTimersByTime(AUTO_EXPAND_DELAY_MS));

		expect(store().expanded.has("folder")).toBe(false);
	});
});

describe("onDragMove with no drop target", () => {
	test("below the container, the item targets the root level after the last group", () => {
		const result = render();
		movePointerTo(CONTAINER_BOTTOM + 10);

		dragMove(result, "leaf", null);

		expect(store().dragTarget).toEqual({
			anchorId: lastSlotId("group"),
			parentId: null,
			mode: DropMode.LastRoot,
		});
	});

	test("dragging the last group itself below the container targets nothing", () => {
		const result = render();
		movePointerTo(CONTAINER_BOTTOM + 10);

		dragMove(result, "group", null);

		expect(store().dragTarget).toBeNull();
	});

	test("inside the container but over nothing, the target is cleared", () => {
		const result = render();
		movePointerTo(ROW_TOP);

		dragMove(result, "leaf", null);

		expect(store().dragTarget).toBeNull();
	});
});

describe("onDragEnd", () => {
	test("a drop below the container becomes an `after` on the last root item", () => {
		const result = render();
		movePointerTo(CONTAINER_BOTTOM + 10);
		dragMove(result, "leaf", null);

		dragEnd(result);

		expect(onDrop).toHaveBeenCalledWith(["leaf"], "group", DropMode.After);
	});

	test("commits a `before` drop as-is", () => {
		const result = render();
		movePointerTo(ROW_TOP + 1);
		dragMove(result, "leaf", overRow("folder"));

		dragEnd(result);

		expect(onDrop).toHaveBeenCalledWith(["leaf"], "folder", DropMode.Before);
	});

	test("commits an `after` drop as-is", () => {
		const result = render();
		movePointerTo(ROW_TOP + ROW_HEIGHT - DROP_AFTER_ZONE_PX);
		dragMove(result, "leaf", overRow("folder"));

		dragEnd(result);

		expect(onDrop).toHaveBeenCalledWith(["leaf"], "folder", DropMode.After);
	});

	test("commits an `into` drop as-is", () => {
		const result = render();
		movePointerTo(ROW_TOP + 5);
		dragMove(result, "leaf", overRow("folder"));

		dragEnd(result);

		expect(onDrop).toHaveBeenCalledWith(["leaf"], "folder", DropMode.Into);
	});

	test("a first-child drop becomes an `into` on the group", () => {
		const result = render();
		dragMove(result, "leaf", overRow(firstSlotId("group")));

		dragEnd(result);

		expect(onDrop).toHaveBeenCalledWith(["leaf"], "group", DropMode.Into);
	});

	test("a last-child drop becomes an `after` on the group's current last child", () => {
		const result = render();
		dragMove(result, "folder", overRow(lastSlotId("group")));

		dragEnd(result);

		expect(onDrop).toHaveBeenCalledWith(["folder"], "leaf", DropMode.After);
	});

	test("a last-child drop ignores the dragged item when picking the last child", () => {
		const result = render();
		// `leaf` is already the last child — anchoring after itself would be a no-op, so `folder` is used
		dragMove(result, "leaf", overRow(lastSlotId("group")));

		dragEnd(result);

		expect(onDrop).toHaveBeenCalledWith(["leaf"], "folder", DropMode.After);
	});

	test("a last-child drop into an empty group falls back to an `into`", () => {
		seedTree([link("group"), link("other", [link("x")])]);
		const result = render();
		dragMove(result, "x", overRow(lastSlotId("group")));

		dragEnd(result);

		expect(onDrop).toHaveBeenCalledWith(["x"], "group", DropMode.Into);
	});

	test("ending without a target drops nothing", () => {
		const result = render();

		dragEnd(result);

		expect(onDrop).not.toHaveBeenCalled();
	});

	test("clears the drag state and cancels a pending auto-expand", () => {
		const result = render();
		movePointerTo(ROW_TOP + 5);
		act(() => result.current.onDragStart({ active: { id: "leaf" } } as unknown as DragStartEvent));
		dragMove(result, "leaf", overRow("folder"));

		dragEnd(result);
		act(() => jest.advanceTimersByTime(AUTO_EXPAND_DELAY_MS));

		expect(store().draggedIds).toEqual([]);
		expect(store().dragTarget).toBeNull();
		expect(store().expanded.has("folder")).toBe(false);
	});
});

describe("onDragCancel", () => {
	test("clears the drag state without dropping", () => {
		const result = render();
		movePointerTo(ROW_TOP + 5);
		act(() => result.current.onDragStart({ active: { id: "leaf" } } as unknown as DragStartEvent));
		dragMove(result, "leaf", overRow("folder"));

		act(() => result.current.onDragCancel());
		act(() => jest.advanceTimersByTime(AUTO_EXPAND_DELAY_MS));

		expect(onDrop).not.toHaveBeenCalled();
		expect(store().draggedIds).toEqual([]);
		expect(store().dragTarget).toBeNull();
		expect(store().expanded.has("folder")).toBe(false);
	});

	describe("the click of the release", () => {
		const clicks = jest.fn();
		beforeEach(() => {
			clicks.mockClear();
			document.body.addEventListener("click", clicks);
		});
		afterEach(() => document.body.removeEventListener("click", clicks));

		const cancel = () => {
			const result = render();
			act(() => result.current.onDragStart({ active: { id: "leaf" } } as unknown as DragStartEvent));
			act(() => result.current.onDragCancel());
		};
		const dispatch = (type: string) => document.body.dispatchEvent(new Event(type, { bubbles: true }));

		test("is swallowed, and the next press's click goes through", () => {
			cancel();
			dispatch("pointerup");
			dispatch("click");
			act(() => jest.runOnlyPendingTimers());
			expect(clicks).not.toHaveBeenCalled();

			dispatch("pointerdown");
			dispatch("pointerup");
			dispatch("click");
			expect(clicks).toHaveBeenCalledTimes(1);
		});

		test("a key's click goes through when no release came", () => {
			cancel();
			dispatch("keydown");
			dispatch("click");
			expect(clicks).toHaveBeenCalledTimes(1);
		});
	});
});

describe("dragging a multi-row selection", () => {
	const select = (...ids: string[]) => act(() => navigationTreeStore.setState({ multiSelectedIds: new Set(ids) }));

	test("a descendant of any dragged row is not a target", () => {
		seedTree([link("s1", [link("s1/child")]), link("c"), link("x")]);
		select("s1", "c");
		const result = render();
		movePointerTo(ROW_TOP + 5);

		dragMove(result, "c", overRow("s1/child"));

		expect(store().draggedIds).toEqual(["s1", "c"]);
		expect(store().dragTarget).toBeNull();
	});

	test("a last-child drop anchors after the last child that is not dragged", () => {
		seedTree([link("g", [link("w"), link("x"), link("a")]), link("b")]);
		select("a", "b");
		const result = render();
		dragMove(result, "b", overRow(lastSlotId("g")));

		dragEnd(result);

		expect(onDrop).toHaveBeenCalledWith(["a", "b"], "x", DropMode.After);
	});

	test("drops every dragged row at once and leaves the selection to the save", () => {
		seedTree([link("g", [link("a"), link("b"), link("x")])]);
		select("a", "b");
		const result = render();
		movePointerTo(ROW_TOP + ROW_HEIGHT - DROP_AFTER_ZONE_PX);
		dragMove(result, "a", overRow("x"));

		dragEnd(result);

		expect(onDrop).toHaveBeenCalledTimes(1);
		expect(onDrop).toHaveBeenCalledWith(["a", "b"], "x", DropMode.After);
		expect([...store().multiSelectedIds]).toEqual(["a", "b"]);
	});

	test("keeps the selection when the drag ends over no target", () => {
		seedTree([link("s1", [link("s1/child")]), link("c"), link("x")]);
		select("s1", "c");
		const result = render();
		movePointerTo(ROW_TOP + 5);
		dragMove(result, "c", overRow("s1/child"));

		dragEnd(result);

		expect(onDrop).not.toHaveBeenCalled();
		expect([...store().multiSelectedIds]).toEqual(["s1", "c"]);
	});

	test("keeps the selection when the drag is cancelled", () => {
		seedTree([link("g", [link("a"), link("b"), link("x")])]);
		select("a", "b");
		const result = render();
		movePointerTo(ROW_TOP + ROW_HEIGHT - DROP_AFTER_ZONE_PX);
		dragMove(result, "a", overRow("x"));

		act(() => result.current.onDragCancel());

		expect(onDrop).not.toHaveBeenCalled();
		expect([...store().multiSelectedIds]).toEqual(["a", "b"]);
		expect(store().draggedIds).toEqual([]);
	});
});

describe("dropping at the end of an ancestor via horizontal pointer offset", () => {
	const movePointerToXY = (clientX: number, clientY: number) =>
		act(() => {
			const event = new Event("pointermove") as PointerEvent;
			Object.assign(event, { clientX, clientY });
			window.dispatchEvent(event);
		});

	const overIndentedRow = (id: string, left: number) => ({
		id,
		rect: { left, top: ROW_TOP, height: ROW_HEIGHT },
	});

	test("moving left on the bottom strip of a trailing descendant targets intermediate ancestors", () => {
		seedTree([link("pepsi", [link("demo", [link("req"), link("meet", [link("m1"), link("m2")])])]), link("next")]);
		const result = render();
		const rectLeft = 58;
		const bottomY = ROW_TOP + ROW_HEIGHT - DROP_AFTER_ZONE_PX;

		movePointerToXY(rectLeft - 1, bottomY);
		dragMove(result, "req", overIndentedRow("m2", rectLeft));
		expect(store().dragTarget).toEqual({
			anchorId: "meet",
			parentId: "demo",
			mode: DropMode.After,
			lineAnchorId: "m2",
			lineDepthDelta: 1,
		});

		movePointerToXY(rectLeft - SIDEBAR_MENU_SUB_INDENT - 1, bottomY);
		dragMove(result, "req", overIndentedRow("m2", rectLeft));
		expect(store().dragTarget).toEqual({
			anchorId: "demo",
			parentId: "pepsi",
			mode: DropMode.After,
			lineAnchorId: "m2",
			lineDepthDelta: 2,
		});

		dragEnd(result);
		expect(onDrop).toHaveBeenCalledWith(["req"], "demo", DropMode.After);
	});
});
