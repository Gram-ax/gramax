import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import placeCursorAfterGallery from "@ext/markdown/elements/gallery/edit/logic/placeCursorAfterGallery";
import type { Node } from "prosemirror-model";
import { EditorState, NodeSelection, TextSelection } from "prosemirror-state";

const schema = getSchema();
const image = (src: string) => schema.nodes.image.create({ src });
const paragraph = (text?: string) => schema.nodes.paragraph.create(null, text ? schema.text(text) : null);

const a = image("./a.png");
const b = image("./b.png");
const galleryOf = () => schema.nodes.gallery.create(null, [a, b]);

const stateOf = (blocks: Node[]) => EditorState.create({ schema, doc: schema.nodes.doc.create(null, blocks) });

const blockNames = (doc: Node) => doc.content.content.map((block) => block.type.name);

describe("placeCursorAfterGallery", () => {
	const blocks = () => [paragraph("Before"), galleryOf(), paragraph("After")];
	const galleryPos = paragraph("Before").nodeSize;
	const afterGallery = galleryPos + galleryOf().nodeSize;

	test("puts the cursor into a new paragraph right after the gallery when one of its items is selected", () => {
		const state = stateOf(blocks());
		const itemSelected = state.apply(state.tr.setSelection(NodeSelection.create(state.doc, galleryPos + 1)));

		const { doc, selection } = itemSelected.apply(placeCursorAfterGallery(itemSelected));

		expect(blockNames(doc)).toEqual(["paragraph", "gallery", "paragraph", "paragraph"]);
		expect(doc.child(1).eq(galleryOf())).toBe(true);
		expect(doc.child(2).childCount).toBe(0);
		expect(doc.child(3).textContent).toBe("After");
		expect(selection).toBeInstanceOf(TextSelection);
		expect(selection.from).toBe(afterGallery + 1);
	});

	test("does the same when the whole gallery is selected", () => {
		const state = stateOf(blocks());
		const gallerySelected = state.apply(state.tr.setSelection(NodeSelection.create(state.doc, galleryPos)));

		const { doc, selection } = gallerySelected.apply(placeCursorAfterGallery(gallerySelected));

		expect(blockNames(doc)).toEqual(["paragraph", "gallery", "paragraph", "paragraph"]);
		expect(selection.from).toBe(afterGallery + 1);
	});

	test("leaves an image outside a gallery alone", () => {
		const state = stateOf([paragraph("Before"), image("./a.png"), paragraph("After")]);
		const imageSelected = state.apply(state.tr.setSelection(NodeSelection.create(state.doc, galleryPos)));

		expect(placeCursorAfterGallery(imageSelected)).toBeNull();
	});

	test("leaves a text cursor alone", () => {
		const state = stateOf(blocks());
		const inText = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 2)));

		expect(placeCursorAfterGallery(inText)).toBeNull();
	});
});
