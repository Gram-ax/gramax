import type { ChangeStop } from "@ext/git/core/Diff/logic/changeStops";
import collapseDeleted from "@ext/git/core/Diff/logic/collapseDeleted";
import onlyChanges, {
	type OnlyChangesMeta,
	onlyChangesKey,
	setOnlyChanges,
	visiblePos,
} from "@ext/git/core/Diff/logic/onlyChanges";
import topLevelBlocks from "@ext/git/core/Diff/logic/topLevelBlocks";
import { Schema } from "prosemirror-model";
import { EditorState, TextSelection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		heading: { group: "block", content: "text*", toDOM: () => ["h1", 0] },
		paragraph: { group: "block", content: "text*", toDOM: () => ["p", 0] },
		text: {},
	},
});

// jsdom lacks elementFromPoint, which ProseMirror calls on mousedown.
beforeAll(() => {
	// biome-ignore lint/suspicious/noExplicitAny: jsdom stub
	(document as any).elementFromPoint = () => null;
});

const BLOCKS = 12;

const mount = () => {
	const place = document.createElement("div");
	document.body.appendChild(place);

	const content = Array.from({ length: BLOCKS }, (_, index) =>
		index === 0
			? schema.node("heading", null, [schema.text("Заголовок статьи")])
			: schema.node("paragraph", null, [schema.text(`Абзац ${index}`)]),
	);

	return new EditorView(place, {
		state: EditorState.create({
			schema,
			doc: schema.node("doc", null, content),
			plugins: [collapseDeleted(() => []), onlyChanges()],
		}),
	});
};

const pushModel = (view: EditorView) => {
	const blocks = topLevelBlocks(view.state.doc);
	const stops: ChangeStop[] = [{ pos: blocks[10].from, isDeleted: false, order: blocks[10].from }];
	view.dispatch(view.state.tr.setMeta(onlyChangesKey, { type: "model", stops, keepVisible: [] } as OnlyChangesMeta));
};

const hidden = (view: EditorView) => view.dom.querySelectorAll(".diff-collapsed-block");
const zigzags = (view: EditorView) => view.dom.querySelectorAll<HTMLElement>(".diff-collapsed");

describe("onlyChanges in a live view", () => {
	it("hides untouched blocks and puts a zigzag in their place", () => {
		const view = mount();
		pushModel(view);

		expect(hidden(view)).toHaveLength(0);

		setOnlyChanges(view, true);

		expect(hidden(view)).toHaveLength(8);
		expect(zigzags(view)).toHaveLength(1);
		expect(zigzags(view)[0].textContent).toContain("8");
	});

	it("never hides the article title", () => {
		const view = mount();
		pushModel(view);
		setOnlyChanges(view, true);

		expect(view.dom.firstElementChild.classList.contains("diff-collapsed-block")).toBe(false);
	});

	it("keeps the article editable outside the hidden text", () => {
		const view = mount();
		pushModel(view);
		setOnlyChanges(view, true);
		expect(view.editable).toBe(true);

		const visible = topLevelBlocks(view.state.doc)[10];
		view.dispatch(view.state.tr.insertText("!", visible.from + 1));
		expect(view.state.doc.textContent).toContain("!Абзац 10");
	});

	it("refuses an edit that reaches into the hidden text", () => {
		const view = mount();
		pushModel(view);
		setOnlyChanges(view, true);
		const [range] = onlyChangesKey.getState(view.state)?.ranges ?? [];
		expect(range).toBeDefined();

		const before = view.state.doc;
		view.dispatch(view.state.tr.delete(range.from - 1, range.to + 1));
		expect(view.state.doc.eq(before)).toBe(true);

		view.dispatch(view.state.tr.insertText("x", range.from + 2));
		expect(view.state.doc.eq(before)).toBe(true);
	});

	it("lets a sync without history through", () => {
		const view = mount();
		pushModel(view);
		setOnlyChanges(view, true);
		const [range] = onlyChangesKey.getState(view.state)?.ranges ?? [];

		view.dispatch(view.state.tr.insertText("x", range.from + 2).setMeta("addToHistory", false));
		expect(view.state.doc.textContent).toContain("x");
	});

	it("moves a caret that lands in the hidden text out of it", () => {
		const view = mount();
		pushModel(view);
		setOnlyChanges(view, true);
		const [range] = onlyChangesKey.getState(view.state)?.ranges ?? [];

		view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, range.from + 2)));
		const { head } = view.state.selection;
		expect(head <= range.from || head >= range.to).toBe(true);
	});

	it("keeps the context around a change while typing above it, before the model catches up", () => {
		const view = mount();
		pushModel(view);
		setOnlyChanges(view, true);
		const spans = () =>
			(onlyChangesKey.getState(view.state)?.ranges ?? []).map((range) => [range.firstIndex, range.lastIndex]);
		const before = spans();
		const caretInChange = topLevelBlocks(view.state.doc)[10].from + 2;

		const tr = view.state.tr.insertText("ааа", 2);
		view.dispatch(tr.setSelection(TextSelection.create(tr.doc, tr.mapping.map(caretInChange))));
		expect(spans()).toEqual(before);
	});

	it("shows a new block with the caret right away", () => {
		const view = mount();
		pushModel(view);
		setOnlyChanges(view, true);
		const [range] = onlyChangesKey.getState(view.state)?.ranges ?? [];

		const tr = view.state.tr.insert(range.to, schema.node("paragraph", null, [schema.text("Новый абзац")]));
		view.dispatch(tr.setSelection(TextSelection.create(tr.doc, range.to + 3)));

		const added = [...view.dom.children].find((node) => node.textContent === "Новый абзац");
		expect(added).toBeDefined();
		expect(added?.classList.contains("diff-collapsed-block")).toBe(false);
	});

	it("gives the whole text back when the mode is off", () => {
		const view = mount();
		pushModel(view);
		setOnlyChanges(view, true);
		setOnlyChanges(view, false);
		expect(hidden(view)).toHaveLength(0);
	});

	it("opens the gap when the zigzag is clicked", () => {
		const view = mount();
		pushModel(view);
		setOnlyChanges(view, true);

		zigzags(view)[0].dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

		expect(hidden(view)).toHaveLength(0);
		expect(zigzags(view)).toHaveLength(0);
	});

	it("collapses again after the mode is switched off and on", () => {
		const view = mount();
		pushModel(view);
		setOnlyChanges(view, true);
		zigzags(view)[0].dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

		setOnlyChanges(view, false);
		setOnlyChanges(view, true);

		expect(hidden(view)).toHaveLength(8);
	});
	it("keeps an opened deletion opened across a mode switch", () => {
		const view = mount();
		pushModel(view);

		const deleted = document.createElement("div");
		deleted.className = "diff-deleted-block node-paragraph";
		deleted.textContent = "Удаленный абзац";
		view.dom.appendChild(deleted);
		view.dispatch(view.state.tr);

		deleted.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
		expect(deleted.classList.contains("diff-deleted-collapsed")).toBe(false);

		setOnlyChanges(view, true);
		setOnlyChanges(view, false);

		expect(deleted.classList.contains("diff-deleted-collapsed")).toBe(false);
	});
	it("hides nothing when there are no changes left", () => {
		const view = mount();
		pushModel(view);
		setOnlyChanges(view, true);
		expect(hidden(view)).toHaveLength(8);

		view.dispatch(
			view.state.tr.setMeta(onlyChangesKey, { type: "model", stops: [], keepVisible: [] } as OnlyChangesMeta),
		);

		expect(hidden(view)).toHaveLength(0);
	});

	it("forgets manual expansions when the model changes", () => {
		const view = mount();
		pushModel(view);
		setOnlyChanges(view, true);
		zigzags(view)[0].dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
		expect(hidden(view)).toHaveLength(0);

		const blocks = topLevelBlocks(view.state.doc);
		view.dispatch(
			view.state.tr.setMeta(onlyChangesKey, {
				type: "model",
				stops: [{ pos: blocks[4].from, isDeleted: false, order: blocks[4].from }],
				keepVisible: [],
			} as OnlyChangesMeta),
		);

		expect(hidden(view).length).toBeGreaterThan(0);
	});

	it("keeps expansions when the same model is published again", () => {
		const view = mount();
		pushModel(view);
		setOnlyChanges(view, true);
		zigzags(view)[0].dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

		pushModel(view);

		expect(hidden(view)).toHaveLength(0);
	});

	it("gives a visible position for anything inside a collapsed gap", () => {
		const view = mount();
		pushModel(view);
		setOnlyChanges(view, true);

		const range = onlyChangesKey.getState(view.state).ranges[0];
		const projected = visiblePos(view.state, range.from + 2);

		const blocks = topLevelBlocks(view.state.doc);
		const landed = blocks.find((block) => projected >= block.from && projected < block.to);

		expect(landed.index).toBeLessThan(range.firstIndex);
	});
});
