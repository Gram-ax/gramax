import inlineComponentChanges, { inlineComponentChangesKey } from "@ext/git/core/Diff/logic/inlineComponentChanges";
import insertedText from "@ext/git/core/Diff/logic/insertedText";
import linkChanges, { linkChangesKey } from "@ext/git/core/Diff/logic/linkChanges";
import type { MovedMarker } from "@ext/git/core/Diff/logic/movedMarkers";
import movedMarkersPlugin, { movedMarkersKey } from "@ext/git/core/Diff/logic/movedMarkersPlugin";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import type { DiffChange } from "@gaurussel/tiptap-diff-utility";
import type { JSONContent } from "@tiptap/core";
import type { Node } from "prosemirror-model";
import { EditorState, type Plugin, type PluginKey } from "prosemirror-state";

const schema = getSchema();

const attrsOf = (spec: { attrs?: Record<string, unknown> } | undefined, values: Record<string, unknown>) => ({
	...Object.fromEntries(Object.keys(spec?.attrs ?? {}).map((key) => [key, null])),
	...values,
});
const text = (value: string): JSONContent => ({ type: "text", text: value });
const link = (value: string, href: string): JSONContent => ({
	type: "text",
	text: value,
	marks: [{ type: "link", attrs: attrsOf(schema.marks.link.spec, { href }) }],
});
const component = (value: string): JSONContent => ({
	type: "inlineMd_component",
	attrs: { comment: {}, text: `[kbd:${value}]`, tag: [] },
});
const p = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const docOf = (...content: JSONContent[]) => schema.nodeFromJSON({ type: "doc", content });

const decorated = (plugin: Plugin, state: EditorState) => {
	const set = plugin.props.decorations?.call(plugin, state);
	return (set?.find() ?? []).map(({ from, to }) => ({ from, to, text: state.doc.textBetween(from, to) }));
};

const typeAbove = (state: EditorState) => state.applyTransaction(state.tr.insertText("Новое. ", 1)).state;
const deleteLastBlock = (state: EditorState) => {
	const { doc } = state;
	const last = doc.child(doc.childCount - 1);
	return state.applyTransaction(state.tr.delete(doc.content.size - last.nodeSize, doc.content.size)).state;
};
const refresh = (state: EditorState, key: PluginKey) => state.applyTransaction(state.tr.setMeta(key, true)).state;

const modified = (before: Node, after: Node, posB: number): DiffChange => ({
	type: "modified",
	from: posB,
	to: posB + after.nodeSize,
	nodeA: before,
	posA: posB,
	nodeB: after,
	posB,
});

describe("link changes decorations", () => {
	const setup = () => {
		const doc = docOf(p(text("Вводный абзац.")), p(text("См. "), link("документацию", "https://new")));
		const before = schema.nodeFromJSON(p(text("См. "), link("документацию", "https://old")));
		const changes = [modified(before, doc.child(1), doc.child(0).nodeSize)];
		const plugin = linkChanges(() => changes);
		return { plugin, state: EditorState.create({ doc, plugins: [plugin] }) };
	};

	it("keeps the decoration on the link while typing above, before the next model update", () => {
		const { plugin, state } = setup();
		expect(decorated(plugin, typeAbove(state)).map((item) => item.text)).toEqual(["документацию"]);
	});

	it("survives deleting the decorated block at the end of the doc, even on a stale rebuild", () => {
		const { plugin, state } = setup();
		const deleted = deleteLastBlock(state);
		expect(decorated(plugin, deleted)).toEqual([]);
		expect(() => decorated(plugin, refresh(deleted, linkChangesKey))).not.toThrow();
		expect(decorated(plugin, refresh(deleted, linkChangesKey))).toEqual([]);
	});
});

describe("inline component decorations", () => {
	const setup = () => {
		const doc = docOf(p(text("Вводный абзац.")), p(text("Нажми "), component("Ctrl+Y")));
		const before = schema.nodeFromJSON(p(text("Нажми "), component("Ctrl+Z")));
		const changes = [modified(before, doc.child(1), doc.child(0).nodeSize)];
		const plugin = inlineComponentChanges(() => changes);
		return { plugin, state: EditorState.create({ doc, plugins: [plugin] }) };
	};

	it("keeps the frame on the component while typing above", () => {
		const { plugin, state } = setup();
		const [frame] = decorated(plugin, state);
		const typed = typeAbove(state);
		const [moved] = decorated(plugin, typed);
		expect(moved.from - frame.from).toBe("Новое. ".length);
		expect(typed.doc.nodeAt(moved.from)?.type.name).toBe("inlineMd_component");
	});

	it("does not throw when the doc shrank below a stale position", () => {
		const { plugin, state } = setup();
		const deleted = deleteLastBlock(state);
		expect(() => refresh(deleted, inlineComponentChangesKey)).not.toThrow();
		expect(decorated(plugin, refresh(deleted, inlineComponentChangesKey))).toEqual([]);
	});
});

describe("moved markers", () => {
	const setup = () => {
		const doc = docOf(p(text("Альфа")), p(text("Бета")));
		const markers: MovedMarker[] = [
			{ pairId: "1", side: "to", pos: doc.child(0).nodeSize, direction: "down", preview: "Бета" },
		];
		const plugin = movedMarkersPlugin(() => markers);
		return { plugin, markers, state: EditorState.create({ doc, plugins: [plugin] }) };
	};

	it("maps markers on a doc change without a model update instead of rebuilding from stale positions", () => {
		const { plugin, state, markers } = setup();
		const typed = typeAbove(state);
		const [marker] = decorated(plugin, typed);
		expect(marker.from).toBe(markers[0].pos + "Новое. ".length);
	});

	it("rebuilds from the model only on its meta", () => {
		const { plugin, state, markers } = setup();
		const typed = typeAbove(state);
		markers[0] = { ...markers[0], pos: 0 };
		expect(decorated(plugin, refresh(typed, movedMarkersKey)).map(({ from }) => from)).toEqual([0]);
	});
});

describe("inserted text decorations", () => {
	const setup = () => {
		const doc = docOf(p(text("Вводный абзац.")), p(text("Вставка")));
		const store: { changes: DiffChange[] } = {
			changes: [{ type: "inserted", posB: doc.child(0).nodeSize, nodeB: doc.child(1) } as DiffChange],
		};
		const plugin = insertedText(() => store.changes);
		return { plugin, store, state: EditorState.create({ doc, plugins: [plugin] }) };
	};

	it("keeps the highlight on the inserted text while typing above, before the library flush", () => {
		const { plugin, state } = setup();
		expect(decorated(plugin, typeAbove(state)).map((item) => item.text)).toEqual(["Вставка"]);
	});

	it("picks up a new change set within the same transaction and skips entries that no longer match the doc", () => {
		const { plugin, state, store } = setup();
		const typed = typeAbove(state);
		store.changes = [...store.changes];
		const next = typed.applyTransaction(typed.tr).state;
		expect(decorated(plugin, next)).toEqual([]);
	});

	it("does not throw when the inserted block at the end of the doc is deleted", () => {
		const { plugin, state, store } = setup();
		const deleted = deleteLastBlock(state);
		expect(decorated(plugin, deleted)).toEqual([]);
		store.changes = [...store.changes];
		expect(() => decorated(plugin, deleted.applyTransaction(deleted.tr).state)).not.toThrow();
	});
});
