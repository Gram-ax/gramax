import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import {
	dropIntoGallery,
	getDropSide,
	isMergeZone,
	mergeIntoGallery,
} from "@ext/markdown/elements/gallery/edit/logic/galleryDrop";
import type { Node } from "prosemirror-model";
import { EditorState, type NodeSelection } from "prosemirror-state";

const schema = getSchema();
const image = (src: string) => schema.nodes.image.create({ src });
const gallery = (items: Node[]) => schema.nodes.gallery.create(null, items);
const paragraph = () => schema.nodes.paragraph.create();

const posOf = (doc: Node, target: Node) => {
	let found = -1;
	doc.descendants((node, pos) => {
		if (node === target) found = pos;
	});
	return found;
};

const srcs = (node: Node) => node.content.content.map((item) => item.attrs.src);

describe("getDropSide", () => {
	const rect = { left: 0, top: 0, width: 100, height: 50 };

	test("drops before an item from its top-left half", () => {
		expect(getDropSide(rect, 10, 10)).toBe("before");
		expect(getDropSide(rect, 40, 20)).toBe("before");
	});

	test("drops after an item from its bottom-right half", () => {
		expect(getDropSide(rect, 90, 40)).toBe("after");
		expect(getDropSide(rect, 60, 30)).toBe("after");
	});
});

describe("dropIntoGallery", () => {
	const a = image("./a.png");
	const b = image("./b.png");
	const c = image("./c.png");

	const stateOf = (blocks: Node[]) =>
		EditorState.create({ schema, doc: schema.nodes.doc.create(null, [...blocks, paragraph()]) });

	test("moves a block from the article into the gallery at the given place", () => {
		const outside = image("./x.png");
		const state = stateOf([gallery([a, b]), outside]);
		const galleryPos = 0;

		const { doc, selection } = state.apply(
			dropIntoGallery(state.tr, galleryPos, 1, outside, posOf(state.doc, outside)),
		);

		expect(srcs(doc.child(0))).toEqual(["./a.png", "./x.png", "./b.png"]);
		expect(doc.child(1).type.name).toBe("paragraph");
		expect((selection as NodeSelection).node).toBe(outside);
	});

	test("reorders items inside the gallery", () => {
		const state = stateOf([gallery([a, b, c])]);

		const { doc } = state.apply(dropIntoGallery(state.tr, 0, 3, a, posOf(state.doc, a)));

		expect(srcs(doc.child(0))).toEqual(["./b.png", "./c.png", "./a.png"]);
	});

	test("moves an item between galleries", () => {
		const state = stateOf([gallery([a, b]), paragraph(), gallery([c])]);
		const target = posOf(state.doc, state.doc.child(2));

		const { doc } = state.apply(dropIntoGallery(state.tr, target, 0, b, posOf(state.doc, b)));

		expect(srcs(doc.child(0))).toEqual(["./a.png"]);
		expect(srcs(doc.child(2))).toEqual(["./b.png", "./c.png"]);
	});

	test("inserts a copy when the block is not moved", () => {
		const state = stateOf([gallery([a])]);
		const copy = image("./copy.png");

		const { doc } = state.apply(dropIntoGallery(state.tr, 0, 0, copy, null));

		expect(srcs(doc.child(0))).toEqual(["./copy.png", "./a.png"]);
	});

	test("marks the transaction as a drop so the moved file is kept", () => {
		const outside = image("./x.png");
		const state = stateOf([gallery([a]), outside]);

		const tr = dropIntoGallery(state.tr, 0, 1, outside, posOf(state.doc, outside));

		expect(tr.getMeta("uiEvent")).toBe("drop");
	});

	test("takes the last item out of its gallery", () => {
		const state = stateOf([gallery([a]), paragraph(), gallery([c])]);
		const target = posOf(state.doc, state.doc.child(2));

		const { doc } = state.apply(dropIntoGallery(state.tr, target, 1, a, posOf(state.doc, a)));
		const galleries: Node[] = [];
		doc.forEach((node) => {
			if (node.type.name === "gallery") galleries.push(node);
		});

		expect(galleries.map(srcs)).toEqual([["./c.png", "./a.png"]]);
	});
});

describe("isMergeZone", () => {
	const rect = { top: 100, height: 200 };

	test("merges when the pointer is over the middle of the block", () => {
		expect(isMergeZone(rect, 200)).toBe(true);
		expect(isMergeZone(rect, 160)).toBe(true);
	});

	test("leaves the top and bottom quarters to an ordinary drop between blocks", () => {
		expect(isMergeZone(rect, 120)).toBe(false);
		expect(isMergeZone(rect, 280)).toBe(false);
	});
});

describe("mergeIntoGallery", () => {
	const stateOf = (blocks: Node[]) =>
		EditorState.create({ schema, doc: schema.nodes.doc.create(null, [...blocks, paragraph()]) });

	test("turns the target and the dragged block into a gallery", () => {
		const target = image("./t.png");
		const dragged = image("./d.png");
		const state = stateOf([target, paragraph(), dragged]);

		const { doc, selection } = state.apply(
			mergeIntoGallery(state.tr, posOf(state.doc, target), "after", dragged, posOf(state.doc, dragged)),
		);

		expect(doc.child(0).type.name).toBe("gallery");
		expect(srcs(doc.child(0))).toEqual(["./t.png", "./d.png"]);
		expect(doc.child(0).firstChild).toBe(target);
		expect((selection as NodeSelection).node).toBe(dragged);
	});

	test("puts the dragged block first when dropped on the start of the target", () => {
		const target = image("./t.png");
		const dragged = image("./d.png");
		const state = stateOf([paragraph(), target, dragged]);

		const { doc } = state.apply(
			mergeIntoGallery(state.tr, posOf(state.doc, target), "before", dragged, posOf(state.doc, dragged)),
		);

		expect(srcs(doc.child(1))).toEqual(["./d.png", "./t.png"]);
	});

	test("takes an item out of another gallery", () => {
		const target = image("./t.png");
		const dragged = image("./d.png");
		const state = stateOf([gallery([image("./a.png"), dragged]), target]);

		const { doc } = state.apply(
			mergeIntoGallery(state.tr, posOf(state.doc, target), "after", dragged, posOf(state.doc, dragged)),
		);

		expect(srcs(doc.child(0))).toEqual(["./a.png"]);
		expect(srcs(doc.child(1))).toEqual(["./t.png", "./d.png"]);
		expect(
			mergeIntoGallery(state.tr, posOf(state.doc, target), "after", dragged, posOf(state.doc, dragged)).getMeta(
				"uiEvent",
			),
		).toBe("drop");
	});
});
