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

const mount = (options?: { gutter?: boolean }) => {
	const place = document.createElement("div");
	document.body.appendChild(place);

	const view = new EditorView(place, {
		state: EditorState.create({
			schema,
			doc: schema.node("doc", null, [schema.node("paragraph", null, [schema.text("Текст со значком")])]),
			plugins: [collapseDeleted(() => [{ type: "deleted", from: 1, to: 1 }], undefined, options)],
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

// A popover has no left margin: the fold drawn in the text is the only one that fits there.
describe("without a gutter to draw in", () => {
	it("leaves a deleted block alone instead of hiding it behind a marker nobody can see", () => {
		const { block } = mount({ gutter: false });

		expect(block.querySelector(":scope > .diff-deleted-marker")).toBeNull();
		expect(block.classList.contains("diff-deleted-collapsed")).toBe(false);
	});

	it("still folds a long deletion inside the text", () => {
		const place = document.createElement("div");
		document.body.appendChild(place);
		const long = Array.from({ length: 40 }, (_, index) => `слово${index}`).join(" ");
		const view = new EditorView(place, {
			state: EditorState.create({
				schema,
				doc: schema.node("doc", null, [schema.node("paragraph", null, [schema.text("Текст")])]),
				plugins: [
					collapseDeleted(
						() => [{ type: "modified", from: 0, to: 1 }],
						() => 0,
						{ gutter: false },
					),
				],
			}),
		});

		const inline = document.createElement("span");
		inline.className = "diff-inline-deleted";
		inline.textContent = long;
		view.dom.querySelector("p")?.appendChild(inline);
		view.dispatch(view.state.tr);

		expect(inline.classList.contains("diff-inline-collapsible")).toBe(true);
		expect(inline.classList.contains("diff-inline-collapsed")).toBe(true);
	});
});
