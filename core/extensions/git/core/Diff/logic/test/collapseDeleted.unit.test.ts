import collapseDeleted, { collapseDeletedKey } from "@ext/git/core/Diff/logic/collapseDeleted";
import type { DiffChange } from "@gaurussel/tiptap-diff-utility";
import { Schema } from "prosemirror-model";
import { EditorState } from "prosemirror-state";

const schema = new Schema({
	nodes: {
		doc: { content: "paragraph+" },
		paragraph: { content: "text*", toDOM: () => ["p", 0] },
		text: {},
	},
});

// Must be non-empty: with no changes the plugin treats the diff as off and drops every key.
const SOME_CHANGES: DiffChange[] = [{ type: "deleted", from: 1, to: 1 } as DiffChange];

const newState = () =>
	EditorState.create({
		schema,
		doc: schema.node("doc", null, [schema.node("paragraph", null, [schema.text("Первый абзац")])]),
		plugins: [collapseDeleted(() => SOME_CHANGES)],
	});

const toggle = (state: EditorState, key: string) => state.apply(state.tr.setMeta(collapseDeletedKey, key));
const expand = (state: EditorState, key: string) => state.apply(state.tr.setMeta(collapseDeletedKey, { expand: key }));
const expanded = (state: EditorState) => [...(collapseDeletedKey.getState(state) ?? new Set<string>())].sort();

describe("collapse state", () => {
	it("starts with everything collapsed", () => {
		expect(expanded(newState())).toEqual([]);
	});

	it("expands and collapses the same block back", () => {
		const opened = toggle(newState(), "deleted-5");
		expect(expanded(opened)).toEqual(["deleted-5"]);

		expect(expanded(toggle(opened, "deleted-5"))).toEqual([]);
	});

	it("keeps blocks apart — two deletions do not share state", () => {
		const state = toggle(toggle(newState(), "deleted-5"), "deleted-9");

		expect(expanded(state)).toEqual(["deleted-5", "deleted-9"]);
	});

	it("only expands on navigation, so an open block stays open", () => {
		const opened = expand(newState(), "deleted-5");
		expect(expanded(opened)).toEqual(["deleted-5"]);

		expect(expanded(expand(opened, "deleted-5"))).toEqual(["deleted-5"]);
	});

	it("moves open keys along with an edit above them", () => {
		const opened = ["deleted-5", "inline-7", "column-9-2"].reduce(toggle, newState());

		const afterTyping = opened.apply(opened.tr.insertText("а", 1));

		expect(expanded(afterTyping)).toEqual(["column-10-2", "deleted-6", "inline-8"]);
	});
});
