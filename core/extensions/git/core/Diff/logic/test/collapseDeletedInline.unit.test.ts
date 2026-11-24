import collapseDeleted from "@ext/git/core/Diff/logic/collapseDeleted";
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

const mount = () => {
	const place = document.createElement("div");
	document.body.appendChild(place);

	const view = new EditorView(place, {
		state: EditorState.create({
			schema,
			doc: schema.node("doc", null, [schema.node("paragraph", null, [schema.text("Текст со значком")])]),
			plugins: [collapseDeleted(() => [{ type: "deleted", from: 1, to: 1 }])],
		}),
	});

	const inline = document.createElement("icon-react-component");
	inline.className = "diff-deleted-block node-icon";
	view.dom.querySelector("p")?.appendChild(inline);

	const block = document.createElement("div");
	block.className = "diff-deleted-block node-paragraph";
	block.textContent = "Удаленный абзац";
	view.dom.appendChild(block);

	view.dispatch(view.state.tr);
	return { view, inline, block };
};

describe("inline deleted widget", () => {
	it("is left in place: no marker, no collapsed class, no key", () => {
		const { inline } = mount();

		expect(inline.querySelector(".diff-deleted-marker")).toBeNull();
		expect(inline.classList.contains("diff-deleted-collapsed")).toBe(false);
		expect(inline.dataset.diffKey).toBeUndefined();
	});

	it("does not stop the block deletion next to it from collapsing", () => {
		const { block } = mount();

		expect(block.querySelector(":scope > .diff-deleted-marker")).not.toBeNull();
		expect(block.classList.contains("diff-deleted-collapsed")).toBe(true);
	});
});
