import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import {
	addToGallery,
	canAddToGallery,
	findNodePos,
	wrapInGallery,
} from "@ext/markdown/elements/gallery/edit/logic/addToGallery";
import type { Node } from "prosemirror-model";
import { EditorState, type NodeSelection } from "prosemirror-state";

const schema = getSchema();
const image = (src: string) => schema.nodes.image.create({ src });
const gallery = (items: Node[]) => schema.nodes.gallery.create(null, items);
const paragraph = () => schema.nodes.paragraph.create();
const images = (count: number, prefix: string) =>
	Array.from({ length: count }, (_, index) => image(`./${prefix}${index}.png`));

const stateOf = (blocks: Node[]) =>
	EditorState.create({ schema, doc: schema.nodes.doc.create(null, [...blocks, paragraph()]) });

const srcs = (node: Node) => node.content.content.map((item) => item.attrs.src);

describe("addToGallery", () => {
	const a = image("./a.png");
	const b = image("./b.png");

	test("makes a gallery of a single image and the added ones, keeping the image itself", () => {
		const x = image("./x.png");
		const state = stateOf([a]);

		const { doc, selection } = state.apply(addToGallery(state.tr, 0, [x]));

		expect(doc.child(0).type.name).toBe("gallery");
		expect(doc.child(0).child(0)).toBe(a);
		expect(srcs(doc.child(0))).toEqual(["./a.png", "./x.png"]);
		expect((selection as NodeSelection).node).toBe(x);
	});

	test("puts the added images right after the selected item of a gallery", () => {
		const x = image("./x.png");
		const state = stateOf([gallery([a, b])]);

		const { doc } = state.apply(addToGallery(state.tr, findNodePos(state.doc, a), [x]));

		expect(srcs(doc.child(0))).toEqual(["./a.png", "./x.png", "./b.png"]);
	});

	test("appends the added images to the end of a selected gallery", () => {
		const x = image("./x.png");
		const state = stateOf([gallery([a, b])]);

		const { doc } = state.apply(addToGallery(state.tr, 0, [x]));

		expect(srcs(doc.child(0))).toEqual(["./a.png", "./b.png", "./x.png"]);
	});

	test("keeps the gallery items in place and puts what does not fit below the gallery", () => {
		const items = images(9, "g");
		const added = images(3, "n");
		const state = stateOf([gallery(items)]);

		const { doc } = state.apply(addToGallery(state.tr, findNodePos(state.doc, items[0]), added));

		expect(doc.child(0).childCount).toBe(10);
		expect(doc.child(0).child(1)).toBe(added[0]);
		expect(doc.child(0).lastChild).toBe(items[8]);
		expect([doc.child(1), doc.child(2)]).toEqual([added[1], added[2]]);
	});

	test("puts what does not fit into a new gallery below it", () => {
		const added = images(10, "n");
		const state = stateOf([a]);

		const { doc } = state.apply(addToGallery(state.tr, 0, added));

		expect(doc.child(0).childCount).toBe(10);
		expect(doc.child(0).child(0)).toBe(a);
		expect(doc.child(1)).toBe(added[9]);
	});
});

describe("wrapInGallery", () => {
	test("turns an image into a gallery of it and keeps it selected", () => {
		const a = image("./a.png");
		const state = stateOf([a]);

		const { doc, selection } = state.apply(wrapInGallery(state.tr, 0));

		expect(doc.child(0).type.name).toBe("gallery");
		expect(doc.child(0).child(0)).toBe(a);
		expect((selection as NodeSelection).node).toBe(a);
	});
});

describe("canAddToGallery", () => {
	test("accepts media and galleries, not text", () => {
		const a = image("./a.png");
		const { doc } = stateOf([a, gallery([image("./b.png")])]);

		expect(canAddToGallery(doc, 0)).toBe(true);
		expect(canAddToGallery(doc, a.nodeSize)).toBe(true);
		expect(canAddToGallery(doc, doc.content.size - 2)).toBe(false);
	});

	test("accepts a UI mockup and a Mermaid diagram", () => {
		const mermaid = schema.nodes.diagrams.create({ diagramName: "Mermaid", content: "graph TD;" });
		const salt = schema.nodes.diagrams.create({ diagramName: "Salt", content: "[OK]" });
		const { doc } = stateOf([mermaid, salt]);

		expect(canAddToGallery(doc, 0)).toBe(true);
		expect(canAddToGallery(doc, mermaid.nodeSize)).toBe(true);
	});
});
