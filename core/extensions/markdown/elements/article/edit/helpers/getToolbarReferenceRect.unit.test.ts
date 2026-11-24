import { type Editor, posToDOMRect } from "@tiptap/core";
import { Schema } from "@tiptap/pm/model";
import { EditorState, NodeSelection, TextSelection } from "@tiptap/pm/state";
import { CellSelection, tableNodes } from "prosemirror-tables";
import { BLOCK_ANCHOR_ATTR, GROUP_ANCHOR_ATTR, getToolbarReferenceRect } from "./getToolbarReferenceRect";

jest.mock("@tiptap/core", () => ({ ...jest.requireActual("@tiptap/core"), posToDOMRect: jest.fn() }));

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		text: { group: "inline" },
		paragraph: { group: "block", content: "inline*" },
		image: { group: "block", atom: true },
		note: { group: "block", content: "block+" },
		gallery: { group: "block", content: "image+" },
		...tableNodes({ tableGroup: "block", cellContent: "paragraph+", cellAttributes: {} }),
	},
	marks: { file: { attrs: { resourcePath: {} } } },
});

const makeEditor = (state: EditorState, node: HTMLElement) =>
	({ state, view: { nodeDOM: () => node } }) as unknown as Editor;

const container = document.createElement("div");
const media = document.createElement("div");
media.setAttribute(BLOCK_ANCHOR_ATTR, "");
container.appendChild(media);
const containerRect = { x: 100, y: 100, width: 600, height: 400 } as DOMRect;
const mediaRect = { x: 120, y: 200, width: 200, height: 200 } as DOMRect;
container.getBoundingClientRect = () => containerRect;
media.getBoundingClientRect = () => mediaRect;

test("a file anchors to its entire label instead of the cursor", () => {
	const doc = schema.node(
		"doc",
		null,
		schema.node("paragraph", null, schema.text("file.pdf", [schema.mark("file", { resourcePath: "./file.pdf" })])),
	);
	const state = EditorState.create({ doc, selection: TextSelection.create(doc, 4) });
	const editor = makeEditor(state, container);
	getToolbarReferenceRect(editor);
	expect(posToDOMRect).toHaveBeenCalledWith(editor.view, 1, 9);
});

test("an image anchors to its frame", () => {
	const doc = schema.node("doc", null, schema.node("image"));
	const state = EditorState.create({ doc, selection: NodeSelection.create(doc, 0) });
	expect(getToolbarReferenceRect(makeEditor(state, container))).toBe(mediaRect);
});

test.each(["cursor", "node"])("a note with nested media anchors to the whole note for %s selection", (kind) => {
	const doc = schema.node("doc", null, schema.node("note", null, [schema.node("paragraph"), schema.node("image")]));
	const selection = kind === "cursor" ? TextSelection.create(doc, 2) : NodeSelection.create(doc, 0);
	const state = EditorState.create({ doc, selection });
	expect(getToolbarReferenceRect(makeEditor(state, container))).toBe(containerRect);
});

test("a multi-cell selection measures every selected cell", () => {
	const cell = () => schema.node("table_cell", null, schema.node("paragraph", null, schema.text("cell")));
	const row = () => schema.node("table_row", null, [cell(), cell()]);
	const doc = schema.node("doc", null, schema.node("table", null, [row(), row()]));
	const positions: number[] = [];
	doc.descendants((node, pos) => {
		if (node.type.name === "table_cell") positions.push(pos);
	});
	const selection = CellSelection.create(doc, positions[0], positions[3]);
	const state = EditorState.create({ doc, selection });
	const editor = makeEditor(state, container);
	getToolbarReferenceRect(editor);
	expect(posToDOMRect).toHaveBeenCalledWith(editor.view, positions[0] + 1, positions[3] + cell().nodeSize - 1);
});

describe("a gallery", () => {
	const gallery = document.createElement("div");
	const items = document.createElement("div");
	items.setAttribute(GROUP_ANCHOR_ATTR, "");
	const item = document.createElement("div");
	item.setAttribute(BLOCK_ANCHOR_ATTR, "");
	items.appendChild(item);
	gallery.appendChild(items);
	const itemsRect = { x: 100, y: 100, width: 600, height: 300 } as DOMRect;
	items.getBoundingClientRect = () => itemsRect;
	item.getBoundingClientRect = () => mediaRect;

	const doc = schema.node("doc", null, schema.node("gallery", null, [schema.node("image"), schema.node("image")]));

	test("keeps the toolbar on the gallery while an item inside it is selected", () => {
		const state = EditorState.create({ doc, selection: NodeSelection.create(doc, 2) });
		expect(getToolbarReferenceRect(makeEditor(state, gallery))).toBe(itemsRect);
	});

	test("anchors to the items when the gallery itself is selected", () => {
		const state = EditorState.create({ doc, selection: NodeSelection.create(doc, 0) });
		expect(getToolbarReferenceRect(makeEditor(state, gallery))).toBe(itemsRect);
	});
});
