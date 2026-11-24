import { collapseDeletedKey } from "@ext/git/core/Diff/logic/collapseDeleted";
import { Schema } from "prosemirror-model";
import { EditorState, Plugin } from "prosemirror-state";

const schema = new Schema({
	nodes: {
		doc: { content: "paragraph+" },
		paragraph: { content: "text*", toDOM: () => ["p", 0] },
		text: {},
	},
});

const statePlugin = new Plugin<Set<string>>({
	key: collapseDeletedKey,
	state: {
		init: () => new Set<string>(),
		apply: (tr, expanded) => {
			const toggled = tr.getMeta(collapseDeletedKey) as string | undefined;
			if (!toggled) return expanded;

			const next = new Set(expanded);
			if (next.has(toggled)) next.delete(toggled);
			else next.add(toggled);
			return next;
		},
	},
});

const newState = () =>
	EditorState.create({
		schema,
		doc: schema.node("doc", null, [schema.node("paragraph", null, [schema.text("Первый")])]),
		plugins: [statePlugin],
	});

const toggle = (state: EditorState, key: string) => state.apply(state.tr.setMeta(collapseDeletedKey, key));
const expanded = (state: EditorState) => [...(collapseDeletedKey.getState(state) ?? new Set<string>())];

describe("collapse state", () => {
	it("starts with everything collapsed", () => {
		expect(expanded(newState())).toEqual([]);
	});

	it("expands and collapses the same block back", () => {
		const opened = toggle(newState(), "deleted-12");
		expect(expanded(opened)).toEqual(["deleted-12"]);

		expect(expanded(toggle(opened, "deleted-12"))).toEqual([]);
	});

	it("keeps blocks apart — two deletions do not share state", () => {
		const state = toggle(toggle(newState(), "deleted-12"), "deleted-40");

		expect(expanded(state).sort()).toEqual(["deleted-12", "deleted-40"]);
	});

	it("survives an edit in the article", () => {
		const opened = toggle(newState(), "deleted-12");

		const afterTyping = opened.apply(opened.tr.insertText("а", 1));

		expect(expanded(afterTyping)).toEqual(["deleted-12"]);
	});
});
