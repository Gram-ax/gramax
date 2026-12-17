import {
	NAVIGATION_HOVER_ID_ATTR,
	navigationTreeStore,
} from "@ext/navigation/catalog/SidebarNavigation/store/navigationTreeStore";
import { act, renderHook } from "@testing-library/react";
import { link, resetNavigationTreeStore, seedTree } from "./tests/navigationTreeStoreTestUtils";
import { useMultiSelectionReset } from "./useMultiSelectionReset";

const panel = document.createElement("div");
panel.setAttribute("data-sidebar", "content");
const container = document.createElement("div");
const row = document.createElement("button");
row.setAttribute(NAVIGATION_HOVER_ID_ATTR, "a");
const insertionLine = document.createElement("div");
insertionLine.setAttribute("data-sidebar", "sidebar-insertion-line");
const gap = document.createElement("div");
container.append(row, insertionLine, gap);
const belowTree = document.createElement("div");
const control = document.createElement("button");
panel.append(container, belowTree, control);

const popup = document.createElement("div");
popup.addEventListener("keydown", (e) => e.preventDefault());
document.body.append(popup);

const selected = () => navigationTreeStore.getState().multiSelectedIds.size;
const press = (target: EventTarget, event: Event) => act(() => void target.dispatchEvent(event));
const pointerDown = () => new Event("pointerdown", { bubbles: true });
const pointerDownAt = (clientX: number) => new MouseEvent("pointerdown", { bubbles: true, clientX });
Object.defineProperty(panel, "clientWidth", { value: 188 });
const escape = () => new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });

beforeEach(() => {
	resetNavigationTreeStore();
	seedTree([link("a"), link("b")]);
	navigationTreeStore.getState().setMultiSelectEnabled(true);
	navigationTreeStore.setState({ selectedId: "b" });
	navigationTreeStore.getState().toggleMultiSelected("a");
	renderHook(() => useMultiSelectionReset({ current: container }));
});

describe("useMultiSelectionReset", () => {
	it("clears the selection on Escape", () => {
		press(document, escape());

		expect(selected()).toBe(0);
	});

	it("clears the selection when a tooltip consumes Escape on a navigation row", () => {
		const event = escape();
		event.preventDefault();
		document.body.append(panel);
		press(row, event);
		panel.remove();
		expect(selected()).toBe(0);
	});

	it("keeps the selection on an Escape that something else has handled", () => {
		press(popup, escape());

		expect(selected()).toBe(2);
	});

	it("keeps the selection when a control inside a navigation row handles Escape", () => {
		const input = document.createElement("input");
		row.append(input);
		document.body.append(panel);
		const event = escape();
		event.preventDefault();
		press(input, event);
		panel.remove();
		input.remove();
		expect(selected()).toBe(2);
	});

	it("keeps the selection on other keys", () => {
		press(document, new KeyboardEvent("keydown", { key: "a" }));

		expect(selected()).toBe(2);
	});

	it("clears the selection on a press in the empty area of the tree", () => {
		press(gap, pointerDown());

		expect(selected()).toBe(0);
	});

	it("clears the selection on a press in the empty panel area below the tree", () => {
		press(belowTree, pointerDown());

		expect(selected()).toBe(0);
	});

	it("clears the selection on a press on the panel itself", () => {
		press(panel, pointerDownAt(50));

		expect(selected()).toBe(0);
	});

	it("keeps the selection on a press on the panel scrollbar", () => {
		press(panel, pointerDownAt(195));

		expect(selected()).toBe(2);
	});

	it("keeps the selection on an Escape that cancels a drag", () => {
		navigationTreeStore.getState().setDragging("a");

		press(document, escape());

		expect(selected()).toBe(2);
	});

	it("keeps the selection on a press on a row", () => {
		press(row, pointerDown());

		expect(selected()).toBe(2);
	});

	it("keeps the selection on a press on a control of the panel", () => {
		press(control, pointerDown());

		expect(selected()).toBe(2);
	});

	it("keeps the selection on a press on the insertion line between rows", () => {
		// The line lies over the edges of the rows and passes them a click beside its «+»: a Cmd-click there selects
		press(insertionLine, pointerDown());

		expect(selected()).toBe(2);
	});
});
