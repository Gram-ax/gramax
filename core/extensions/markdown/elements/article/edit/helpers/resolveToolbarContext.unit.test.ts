import { Schema } from "@tiptap/pm/model";
import { AllSelection, EditorState, NodeSelection, TextSelection } from "@tiptap/pm/state";
import { resolveToolbarContext } from "./resolveToolbarContext";

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		text: { group: "inline" },
		paragraph: { group: "block", content: "inline*" },
		image: { group: "block", atom: true },
		inlineImage: { group: "inline", inline: true, atom: true },
		note: { group: "block", content: "block+" },
		code_block: { group: "block", content: "text*" },
		gallery: { group: "block", content: "image+" },
	},
	marks: { file: { attrs: { resourcePath: {} } }, strong: {} },
});
const paragraph = schema.node("paragraph", null, schema.text("hello"));
const doc = schema.node("doc", null, [
	schema.node("image"),
	schema.node("note", null, [paragraph, schema.node("code_block", null, schema.text("code"))]),
	paragraph,
]);
const state = (selection: EditorState["selection"]) => EditorState.create({ doc, selection });

describe("resolveToolbarContext", () => {
	const fileMark = schema.mark("file", { resourcePath: "./file.pdf" });
	const fileParagraph = schema.node("paragraph", null, [
		schema.text("before "),
		schema.text("file", [fileMark]),
		schema.text(".pdf", [fileMark, schema.mark("strong")]),
		schema.text(" after"),
	]);
	const fileDoc = schema.node("doc", null, fileParagraph);
	test.each([
		[12, 12],
		[16, 16],
	])("resolves the full file across formatting at %s–%s", (from, to) => {
		const state = EditorState.create({ doc: fileDoc, selection: TextSelection.create(fileDoc, from, to) });
		expect(resolveToolbarContext(state)).toEqual({ kind: "file", from: 8, to: 16, resourcePath: "./file.pdf" });
	});
	test.each([
		[8, 16],
		[10, 12],
		[10, 18],
	])("keeps formatting for a selection over the file at %s–%s", (from, to) => {
		const state = EditorState.create({ doc: fileDoc, selection: TextSelection.create(fileDoc, from, to) });
		expect(resolveToolbarContext(state)).toEqual({ kind: "text" });
	});
	test("prefers the file to its enclosing note", () => {
		const doc = schema.node("doc", null, schema.node("note", null, fileParagraph));
		const state = EditorState.create({ doc, selection: TextSelection.create(doc, 13) });
		expect(resolveToolbarContext(state)).toEqual({ kind: "file", from: 9, to: 17, resourcePath: "./file.pdf" });
	});
	test("selects the actions of an explicitly selected image", () => {
		expect(resolveToolbarContext(state(NodeSelection.create(doc, 0)))).toEqual({ kind: "node", pos: 0 });
	});
	test("offers the gallery actions next to an image selected inside it", () => {
		const doc = schema.node("doc", null, [
			paragraph,
			schema.node("gallery", null, [schema.node("image"), schema.node("image")]),
		]);
		const state = EditorState.create({ doc, selection: NodeSelection.create(doc, 9) });
		expect(resolveToolbarContext(state)).toEqual({ kind: "node", pos: 9, parentPos: 7 });
	});
	test("uses the enclosing note for a cursor", () => {
		expect(resolveToolbarContext(state(TextSelection.create(doc, 3)))).toEqual({ kind: "container", pos: 1 });
	});
	test("uses the nearest container when code is nested inside a note", () => {
		expect(resolveToolbarContext(state(TextSelection.create(doc, 10)))).toEqual({ kind: "container", pos: 9 });
	});
	test("keeps text formatting for selected text inside a note", () => {
		expect(resolveToolbarContext(state(TextSelection.create(doc, 3, 5)))).toEqual({ kind: "text" });
	});
	test("does not choose a block from a multiple-block selection", () => {
		expect(resolveToolbarContext(state(new AllSelection(doc)))).toEqual({ kind: "text" });
	});
});
