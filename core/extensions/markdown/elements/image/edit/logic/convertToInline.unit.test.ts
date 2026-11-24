import getExtensions from "@ext/markdown/core/edit/logic/getExtensions";
import Comment from "@ext/markdown/elements/comment/edit/model/comment";
import { getSchema, type JSONContent } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import { history, undo } from "@tiptap/pm/history";
import type { Node } from "@tiptap/pm/model";
import { EditorState, NodeSelection } from "@tiptap/pm/state";
import { convertImageToInline, getInlineBlocker } from "./convertToInline";

const schema = getSchema([
	...getExtensions({ includeResources: true }),
	Comment,
	Document.extend({ content: "paragraph block+" }),
]);

const text = (value: string): JSONContent[] => (value ? [{ type: "text", text: value }] : undefined);
const paragraph = (value = ""): JSONContent => ({ type: "paragraph", content: text(value) });
const heading = (value: string): JSONContent => ({ type: "heading", attrs: { level: 2 }, content: text(value) });
const image = (attrs: Record<string, unknown> = {}): JSONContent => ({
	type: "image",
	attrs: { src: "./img.png", alt: "Diagram", width: "200px", height: "150px", ...attrs },
});
const list = (...content: JSONContent[]): JSONContent => ({
	type: "bulletList",
	content: [{ type: "listItem", content }],
});

/** The article as a reader sees it: one line per block, an inline image as `[alt]`, a block one as `<alt>`. */
const outline = (doc: Node): string[] => {
	const lines: string[] = [];
	doc.descendants((node) => {
		if (node.type.name === "image") lines.push(`<${node.attrs.alt}>`);
		if (!node.isTextblock) return true;
		let line = node.type.name === "heading" ? "# " : "";
		node.forEach((child) => {
			line += child.isText ? child.text : `[${child.attrs.alt}]`;
		});
		lines.push(line);
		return false;
	});
	return lines;
};

const open = (...blocks: JSONContent[]) => {
	const doc = schema.nodeFromJSON({ type: "doc", content: [paragraph("Title"), ...blocks] });
	let pos: number;
	doc.descendants((node, at) => {
		if (node.type.name === "image") pos = at;
	});
	return { doc, pos };
};

const convert = (...blocks: JSONContent[]) => {
	const { doc, pos } = open(...blocks);
	let state = EditorState.create({ doc, selection: NodeSelection.create(doc, pos), plugins: [history()] });
	const converted = convertImageToInline()(state, (tr) => {
		state = state.apply(tr);
	});
	return { converted, blocker: getInlineBlocker(doc, pos), state };
};

describe("Block image to inline", () => {
	test("joins the end of the paragraph above, a space apart", () => {
		const { converted, blocker, state } = convert(paragraph("Before"), image(), paragraph("After"));

		expect(blocker).toBeNull();
		expect(converted).toBe(true);
		expect(outline(state.doc)).toEqual(["Title", "Before [Diagram]", "After"]);
	});

	test("adds no second space after the one the paragraph ends with", () => {
		const { state } = convert(paragraph("Before "), image());

		expect(outline(state.doc)).toEqual(["Title", "Before [Diagram]"]);
	});

	test.each([
		["the article title", [image(), paragraph("After")], ["Title", "[Diagram] After"]],
		["an empty paragraph", [paragraph(), image(), paragraph("After")], ["Title", "", "[Diagram] After"]],
		["a heading", [heading("Section"), image(), paragraph("After")], ["Title", "# Section", "[Diagram] After"]],
	])("joins the start of the paragraph below when above it is %s", (_, blocks, expected) => {
		const { converted, state } = convert(...blocks);

		expect(converted).toBe(true);
		expect(outline(state.doc)).toEqual(expected);
	});

	test("joins the paragraph beside it inside a list item", () => {
		const { state } = convert(list(paragraph("Item"), image()));

		expect(outline(state.doc)).toEqual(["Title", "Item [Diagram]"]);
	});

	test.each([
		["alone under the title", [image()]],
		["between headings", [heading("One"), image(), heading("Two")]],
		["next to an empty paragraph", [paragraph(), image()]],
	])("stays a block with no paragraph with text beside it: %s", (_, blocks) => {
		const { converted, blocker, state } = convert(...blocks);

		expect(blocker).toBe("no-text");
		expect(converted).toBe(false);
		expect(outline(state.doc)).toContain("<Diagram>");
	});

	test.each([
		["a caption", { title: "Caption" }],
		["a crop", { crop: { x: 10, y: 0, w: 80, h: 100 } }],
		["an annotation", { objects: [{ type: "annotation", x: 10, y: 10, text: "Here", direction: "top-left" }] }],
	])("stays a block while it has %s", (_, attrs) => {
		const { converted, blocker } = convert(paragraph("Before"), image(attrs));

		expect(blocker).toBe("block-parts");
		expect(converted).toBe(false);
	});

	test("keeps the file, its size and its comment, and stays selected", () => {
		const { state } = convert(paragraph("Before"), image({ comment: { id: "c1" } }));
		const selected = (state.selection as NodeSelection).node;

		expect(state.selection).toBeInstanceOf(NodeSelection);
		expect(selected.type.name).toBe("inlineImage");
		expect(selected.attrs).toMatchObject({
			src: "./img.png",
			alt: "Diagram",
			width: "200px",
			height: "150px",
			comment: { id: "c1" },
		});
	});

	test("one undo brings the block back", () => {
		let { state } = convert(paragraph("Before"), image(), paragraph("After"));

		undo(state, (tr) => {
			state = state.apply(tr);
		});

		expect(outline(state.doc)).toEqual(["Title", "Before", "<Diagram>", "After"]);
	});
});
