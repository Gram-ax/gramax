import collapseDeleted from "@ext/git/core/Diff/logic/collapseDeleted";
import type { DiffChange } from "@gaurussel/tiptap-diff-utility";
import { Schema } from "prosemirror-model";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: { group: "block", content: "text*", toDOM: () => ["p", 0] },
		text: {},
	},
});

const mount = (getChanges: () => DiffChange[]) => {
	const place = document.createElement("div");
	document.body.appendChild(place);
	const doc = schema.node("doc", null, [schema.node("paragraph", null, [schema.text("Абзац")])]);
	return new EditorView(place, {
		state: EditorState.create({ schema, doc, plugins: [collapseDeleted(getChanges, () => 0.5)] }),
	});
};

describe("collapseDeleted with an empty model", () => {
	it("does not query the DOM on view updates while there are no changes", () => {
		const view = mount(() => []);
		const query = jest.spyOn(view.dom, "querySelectorAll");

		view.dispatch(view.state.tr.insertText("а", 1));
		view.dispatch(view.state.tr.insertText("б", 2));

		expect(query).not.toHaveBeenCalled();
		view.destroy();
	});

	it("walks the DOM again as soon as changes appear", () => {
		let changes: DiffChange[] = [];
		const view = mount(() => changes);
		const query = jest.spyOn(view.dom, "querySelectorAll");

		changes = [{ type: "inserted", from: 1, to: 6 }];
		view.dispatch(view.state.tr.insertText("а", 1));

		expect(query).toHaveBeenCalled();
		view.destroy();
	});
});
