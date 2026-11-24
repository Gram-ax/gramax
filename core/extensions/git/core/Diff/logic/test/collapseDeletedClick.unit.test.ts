import collapseDeleted, { collapseDeletedKey } from "@ext/git/core/Diff/logic/collapseDeleted";
import type { DiffChange } from "@gaurussel/tiptap-diff-utility";
import { Schema } from "prosemirror-model";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";

const schema = new Schema({
	nodes: {
		doc: { content: "paragraph+" },
		paragraph: { content: "text*", toDOM: () => ["p", 0] },
		text: {},
	},
});

// jsdom lacks elementFromPoint, which ProseMirror calls on mousedown.
beforeAll(() => {
	// biome-ignore lint/suspicious/noExplicitAny: test environment stub
	(document as any).elementFromPoint = () => null;
});

const getSelection = window.getSelection;
afterEach(() => {
	window.getSelection = getSelection;
});

const SOME_CHANGES: DiffChange[] = [{ type: "deleted", from: 1, to: 1 } as DiffChange];

// Must be non-empty: with no changes the plugin skips the DOM walk.
const mount = (getChanges: () => DiffChange[] | undefined = () => [...SOME_CHANGES]) => {
	const place = document.createElement("div");
	document.body.appendChild(place);

	const view = new EditorView(place, {
		state: EditorState.create({
			schema,
			doc: schema.node("doc", null, [schema.node("paragraph", null, [schema.text("Живой текст статьи")])]),
			plugins: [collapseDeleted(getChanges)],
		}),
	});

	const deleted = document.createElement("div");
	deleted.className = "diff-deleted-block node-paragraph";
	deleted.textContent = "Удаленный абзац";
	view.dom.appendChild(deleted);

	// The plugin keys widgets on view update; the test has to trigger one.
	view.dispatch(view.state.tr);

	return { view, deleted };
};

const mousedown = (element: Element, button = 0) => {
	const event = new MouseEvent("mousedown", { bubbles: true, cancelable: true, button });
	element.dispatchEvent(event);
	return event;
};

const click = (element: Element, button = 0) => {
	const event = new MouseEvent("click", { bubbles: true, cancelable: true, button });
	element.dispatchEvent(event);
	return event;
};

const keydown = (element: Element, key: string) => {
	const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
	element.dispatchEvent(event);
	return event;
};

const expandedKeys = (view: EditorView) => [...(collapseDeletedKey.getState(view.state) ?? new Set<string>())];

describe("consecutive deletions", () => {
	it("share one marker and one toggle", () => {
		const { view, deleted } = mount();
		const next = document.createElement("div");
		next.className = "diff-deleted-block node-paragraph";
		next.textContent = "Второй удаленный абзац";
		deleted.after(next);
		view.dispatch(view.state.tr);

		expect(deleted.querySelectorAll(".diff-deleted-marker")).toHaveLength(1);
		expect(next.querySelector(".diff-deleted-marker")).toBeNull();
		expect(next.classList.contains("diff-deleted-continued")).toBe(true);

		click(deleted.querySelector(".diff-deleted-marker") as Element);
		expect(deleted.classList.contains("diff-deleted-collapsed")).toBe(false);
		expect(next.classList.contains("diff-deleted-collapsed")).toBe(false);
	});
});

describe("first render", () => {
	it("collapses a new deletion without the collapse animation", () => {
		const { deleted } = mount();
		expect(deleted.classList.contains("diff-deleted-collapsed")).toBe(true);
		expect(deleted.classList.contains("diff-deleted-settling")).toBe(true);
	});
});

describe("deletion body", () => {
	it("wraps bare text into a body element once", () => {
		const { view, deleted } = mount();
		view.dispatch(view.state.tr);
		view.dispatch(view.state.tr);

		const bodies = deleted.querySelectorAll(".diff-deleted-body");
		expect(bodies).toHaveLength(1);
		expect(bodies[0].textContent).toBe("Удаленный абзац");
		expect([...deleted.childNodes].some((node) => node.nodeType === Node.TEXT_NODE)).toBe(false);
	});

	it("leaves structural children of a deleted list alone", () => {
		const { view, deleted } = mount();
		deleted.textContent = "";
		deleted.classList.replace("node-paragraph", "node-bullet_list");
		const li = document.createElement("li");
		li.textContent = "one";
		deleted.appendChild(li);
		view.dispatch(view.state.tr);

		expect(deleted.querySelector(".diff-deleted-body")).toBeNull();
		expect(li.parentElement).toBe(deleted);
	});

	it("keeps inline children in order inside the body", () => {
		const { view, deleted } = mount();
		deleted.textContent = "";
		deleted.append("A", document.createElement("br"), "B");
		view.dispatch(view.state.tr);

		const body = deleted.querySelector(".diff-deleted-body");
		expect(body?.innerHTML).toBe("A<br>B");
		expect(deleted.firstElementChild?.classList.contains("diff-deleted-marker")).toBe(true);
	});
});

describe("deletion marker", () => {
	it("stays a single element across transactions", () => {
		const { view, deleted } = mount();
		view.dispatch(view.state.tr);
		view.dispatch(view.state.tr.insertText("!", 1));

		expect(deleted.querySelectorAll(".diff-deleted-marker")).toHaveLength(1);
		expect(deleted.firstElementChild?.classList.contains("diff-deleted-marker")).toBe(true);
	});
});

describe("collapse click zone", () => {
	it("does not swallow a click on the article text", () => {
		const { view } = mount();
		const paragraph = view.dom.querySelector("p");

		const event = mousedown(paragraph);
		click(paragraph);

		expect(event.defaultPrevented).toBe(false);
		expect(expandedKeys(view)).toEqual([]);
		view.destroy();
	});

	it("expands on a click on the deleted block", () => {
		const { view, deleted } = mount();

		click(deleted);
		expect(expandedKeys(view)).toHaveLength(1);
		view.destroy();
	});

	it("ignores the right mouse button", () => {
		const { view, deleted } = mount();

		click(deleted, 2);

		expect(expandedKeys(view)).toEqual([]);
		view.destroy();
	});

	it("lets the user select text inside an expanded deletion", () => {
		const { view, deleted } = mount();
		click(deleted);
		expect(expandedKeys(view)).toHaveLength(1);

		// biome-ignore lint/suspicious/noExplicitAny: test environment stub
		(window as any).getSelection = () => ({ toString: () => "Удаленный" });
		click(deleted);

		expect(expandedKeys(view)).toHaveLength(1);
		view.destroy();
	});
});

describe("expanded key", () => {
	it("keeps a deletion open while the user types above it", () => {
		const { view, deleted } = mount();
		click(deleted);
		expect(deleted.classList.contains("diff-deleted-collapsed")).toBe(false);
		const before = deleted.dataset.diffKey;

		view.dispatch(view.state.tr.insertText("x", 1));

		expect(deleted.dataset.diffKey).not.toBe(before);
		expect(expandedKeys(view)).toEqual([deleted.dataset.diffKey]);
		expect(deleted.classList.contains("diff-deleted-collapsed")).toBe(false);
		view.destroy();
	});
});

describe("marker keyboard", () => {
	it("toggles on Enter and Space without editing the document", () => {
		const { view, deleted } = mount();
		const marker = deleted.querySelector(".diff-deleted-marker") as HTMLElement;
		const doc = view.state.doc;

		const enter = keydown(marker, "Enter");
		expect(enter.defaultPrevented).toBe(true);
		expect(deleted.classList.contains("diff-deleted-collapsed")).toBe(false);
		expect(marker.getAttribute("aria-expanded")).toBe("true");

		const space = keydown(marker, " ");
		expect(space.defaultPrevented).toBe(true);
		expect(deleted.classList.contains("diff-deleted-collapsed")).toBe(true);

		expect(view.state.doc).toBe(doc);
		view.destroy();
	});

	it("ignores Enter outside a marker", () => {
		const { view, deleted } = mount();
		const event = keydown(deleted, "Enter");

		expect(event.defaultPrevented).toBe(false);
		expect(expandedKeys(view)).toEqual([]);
		view.destroy();
	});

	it("labels the marker for screen readers", () => {
		const { deleted } = mount();
		expect(deleted.querySelector(".diff-deleted-marker")?.getAttribute("aria-label")).toBeTruthy();
	});
});

describe("diff turned off", () => {
	it("drops expanded keys and leftovers in the article DOM", () => {
		let changes: DiffChange[] = [...SOME_CHANGES];
		const { view, deleted } = mount(() => changes);
		// A real diff publishes a new changes array with the widgets it renders; the stub has to as well.
		changes = [...SOME_CHANGES];
		view.dispatch(view.state.tr);
		click(deleted);
		expect(expandedKeys(view)).toHaveLength(1);

		const scroller = document.createElement("div");
		scroller.className = "scrollableContent diff-marker-room";
		scroller.style.setProperty("--diff-marker-room", "12px");
		scroller.style.setProperty("--diff-marker-own-margin", "0px");
		const cell = document.createElement("td");
		cell.className = "diff-deleted-cell-collapsed";
		cell.dataset.diffKey = "column-3-0";
		const columnMarker = document.createElement("span");
		columnMarker.className = "diff-column-marker";
		cell.appendChild(columnMarker);
		scroller.appendChild(cell);
		view.dom.appendChild(scroller);

		changes = [];
		view.dispatch(view.state.tr);

		expect(expandedKeys(view)).toEqual([]);
		expect(scroller.classList.contains("diff-marker-room")).toBe(false);
		expect(scroller.style.getPropertyValue("--diff-marker-room")).toBe("");
		expect(cell.classList.contains("diff-deleted-cell-collapsed")).toBe(false);
		expect(cell.dataset.diffKey).toBeUndefined();
		expect(view.dom.querySelector(".diff-column-marker")).toBeNull();

		changes = [...SOME_CHANGES];
		view.dispatch(view.state.tr);
		expect(deleted.classList.contains("diff-deleted-collapsed")).toBe(true);
		view.destroy();
	});
});
