import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import normalizeGalleries from "@ext/markdown/elements/gallery/edit/logic/normalizeGalleries";
import { GALLERY_MAX_ITEMS } from "@ext/markdown/elements/gallery/model/gallery";
import type { Node } from "prosemirror-model";
import { EditorState } from "prosemirror-state";

const schema = getSchema();

const image = (index: number) => schema.nodes.image.create({ src: `./${index}.png` });

const stateWith = (items: Node[]) => {
	const gallery = schema.nodes.gallery.create(null, items);
	const doc = schema.nodes.doc.create(null, [gallery, schema.nodes.paragraph.create()]);
	return EditorState.create({ schema, doc });
};

const images = (count: number) => Array.from({ length: count }, (_, index) => image(index));

describe("normalizeGalleries", () => {
	test("leaves a valid gallery untouched", () => {
		expect(normalizeGalleries(stateWith(images(GALLERY_MAX_ITEMS)))).toBeNull();
	});

	test("moves overflowing items right after the gallery in their order", () => {
		const { doc } = normalizeGalleries(stateWith(images(GALLERY_MAX_ITEMS + 2)));

		expect(doc.child(0).type.name).toBe("gallery");
		expect(doc.child(0).childCount).toBe(GALLERY_MAX_ITEMS);
		expect(doc.child(1).attrs.src).toBe(`./${GALLERY_MAX_ITEMS}.png`);
		expect(doc.child(2).attrs.src).toBe(`./${GALLERY_MAX_ITEMS + 1}.png`);
		expect(doc.child(3).type.name).toBe("paragraph");
	});

	test("keeps a UI mockup inside the gallery", () => {
		const mockup = schema.nodes.diagrams.create({ diagramName: "Salt", content: "[OK]" });
		expect(normalizeGalleries(stateWith([image(0), mockup, image(1)]))).toBeNull();
	});

	test("drops the placeholder item the schema fills in", () => {
		const { doc } = normalizeGalleries(stateWith([image(0), schema.nodes.video.create()]));

		expect(doc.child(0).childCount).toBe(1);
		expect(doc.child(0).firstChild.attrs.src).toBe("./0.png");
	});

	test("removes a gallery left without media", () => {
		const { doc } = normalizeGalleries(stateWith([schema.nodes.video.create()]));

		expect(doc.childCount).toBe(1);
		expect(doc.child(0).type.name).toBe("paragraph");
	});
});
