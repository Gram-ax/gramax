import {
	FILE_LINK_ICON_CLASS,
	FILE_LINK_ICON_SELECTED_CLASS,
	fileLinkIconPlugin,
} from "@ext/markdown/elements/file/edit/logic/fileLinkIconPlugin";
import { Schema } from "@tiptap/pm/model";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import type { Decoration, DecorationSet } from "@tiptap/pm/view";

const classOf = (decoration: Decoration) =>
	(decoration as unknown as { type: { attrs: { class: string } } }).type.attrs.class;

const schema = new Schema({
	nodes: {
		doc: { content: "paragraph+" },
		paragraph: { content: "inline*" },
		cut: { group: "inline", inline: true, content: "inline*" },
		text: { group: "inline" },
	},
	marks: { file: { attrs: { resourcePath: { default: null } } }, comment: { attrs: { id: { default: null } } } },
});

const file = (path: string) => schema.marks.file.create({ resourcePath: path });

// "a " + link "doc" (pos 3–6) + " " + link "pdf" split by a comment (pos 7–10)
const doc = schema.node("doc", null, [
	schema.node("paragraph", null, [
		schema.text("a "),
		schema.text("doc", [file("a.docx")]),
		schema.text(" "),
		schema.text("p", [file("b.pdf")]),
		schema.text("df", [file("b.pdf"), schema.marks.comment.create({ id: "1" })]),
	]),
]);

const decorationsAt = (from: number, to: number) => {
	const plugin = fileLinkIconPlugin(schema.marks.file);
	const state = EditorState.create({ doc, plugins: [plugin] });
	const selected = state.apply(state.tr.setSelection(TextSelection.create(state.doc, from, to)));
	const set = plugin.props.decorations.call(plugin, selected) as DecorationSet;
	return set.find().map((d) => ({ from: d.from, to: d.to, class: classOf(d) }));
};

describe("fileLinkIconPlugin", () => {
	it("marks a file link inside an inline node with content", () => {
		const cutDoc = schema.node("doc", null, [
			schema.node("paragraph", null, [schema.node("cut", null, [schema.text("doc", [file("a.docx")])])]),
		]);
		const plugin = fileLinkIconPlugin(schema.marks.file);
		const state = EditorState.create({ doc: cutDoc, plugins: [plugin] });
		const set = plugin.props.decorations.call(plugin, state) as DecorationSet;
		expect(set.find().map((d) => [d.from, d.to])).toEqual([[2, 3]]);
	});

	it("marks the first character of every file link, once per link", () => {
		expect(decorationsAt(1, 1)).toEqual([
			{ from: 3, to: 4, class: FILE_LINK_ICON_CLASS },
			{ from: 7, to: 8, class: FILE_LINK_ICON_CLASS },
		]);
	});

	it("marks the icon selected when the selection starts at the link", () => {
		expect(decorationsAt(3, 6)).toContainEqual({ from: 3, to: 4, class: FILE_LINK_ICON_SELECTED_CLASS });
	});

	it("leaves the icon unselected when the selection starts inside the link", () => {
		expect(decorationsAt(4, 6).map((d) => d.class)).not.toContain(FILE_LINK_ICON_SELECTED_CLASS);
	});

	it("keeps icons in sync while editing without rescanning untouched paragraphs", () => {
		const plugin = fileLinkIconPlugin(schema.marks.file);
		const twoParagraphs = schema.node("doc", null, [
			schema.node("paragraph", null, [schema.text("doc", [file("a.docx")])]),
			schema.node("paragraph", null, [schema.text("x")]),
		]);
		let state = EditorState.create({ doc: twoParagraphs, plugins: [plugin] });
		const icons = () =>
			(plugin.props.decorations.call(plugin, state) as DecorationSet).find().map((d) => [d.from, d.to]);

		state = state.apply(state.tr.insertText("ab", 6));
		expect(icons()).toEqual([[1, 2]]);

		state = state.apply(state.tr.insert(state.doc.content.size - 1, schema.text("pdf", [file("b.pdf")])));
		expect(icons()).toEqual([
			[1, 2],
			[9, 10],
		]);

		state = state.apply(state.tr.delete(1, 4));
		expect(icons()).toEqual([[6, 7]]);
	});

	it("adds and drops the icon when only the file mark changes", () => {
		const plugin = fileLinkIconPlugin(schema.marks.file);
		const plain = schema.node("doc", null, [schema.node("paragraph", null, [schema.text("see report.pdf here")])]);
		let state = EditorState.create({ doc: plain, plugins: [plugin] });
		const icons = () =>
			(plugin.props.decorations.call(plugin, state) as DecorationSet).find().map((d) => [d.from, d.to]);

		state = state.apply(state.tr.addMark(5, 15, file("report.pdf")));
		expect(icons()).toEqual([[5, 6]]);

		state = state.apply(state.tr.removeMark(5, 15, schema.marks.file));
		expect(icons()).toEqual([]);
	});
});
