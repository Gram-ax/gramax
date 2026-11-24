import getExtensions, { getSimpleExtensions } from "@ext/markdown/core/edit/logic/getExtensions";
import Link from "@ext/markdown/elements/link/edit/model/link";
import { Editor, type Extensions } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import type { EditorState } from "@tiptap/pm/state";
import { TextSelection } from "@tiptap/pm/state";

const URL = "https://example.com/page";
const YOUTUBE_URL = "https://www.youtube.com/watch?v=F4ryW8YBZco";

const plainTextPaste = (text: string) =>
	({
		clipboardData: {
			files: [],
			types: ["text/plain"],
			getData: (type: string) => (type === "text" || type === "text/plain" ? text : ""),
		},
	}) as unknown as ClipboardEvent;

const pasteOverSelection = (text: string, from: number, to: number) => {
	const editor = new Editor({
		element: document.createElement("div"),
		extensions: [...getExtensions(), Document],
		content: `<p>${text}</p>`,
	});
	editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, from, to)));
	editor.view.someProp("handlePaste", (handlePaste) => handlePaste(editor.view, plainTextPaste(URL), null));
	return editor;
};

const linkHrefs = (state: EditorState) => {
	const hrefs: string[] = [];
	state.doc.descendants((node) => {
		node.marks.filter((mark) => mark.type.name === "link").forEach((mark) => hrefs.push(mark.attrs.href));
	});
	return hrefs;
};

describe("pasting a url over selected text in the editor", () => {
	test("text typed right after the new link is plain text", () => {
		const editor = pasteOverSelection("смотри это", 1, 11);

		editor.view.dispatch(editor.state.tr.insertText(" и дальше"));

		const [linked, typed] = editor.state.doc.firstChild.content.content;
		expect(linked.text).toBe("смотри это");
		expect(linkHrefs(editor.state)).toEqual([URL]);
		expect(typed.text).toBe(" и дальше");
		expect(typed.marks).toEqual([]);
		expect(() => editor.getHTML()).not.toThrow();
	});

	test("the cursor ends up after the link without a link mark to carry on", () => {
		const editor = pasteOverSelection("смотри это", 1, 11);

		expect(editor.state.selection.empty).toBe(true);
		expect(editor.state.selection.from).toBe(11);
		expect(editor.state.storedMarks ?? []).toEqual([]);
	});
});

describe("pasting a video url with nothing selected", () => {
	const pasteAtCursor = (extensions: Extensions) => {
		const editor = new Editor({
			element: document.createElement("div"),
			extensions,
			content: "<p>смотри это</p>",
		});
		editor.commands.setTextSelection(editor.state.doc.content.size - 1);
		const before = editor.state.doc;
		const handled = editor.view.someProp("handlePaste", (handlePaste) =>
			handlePaste(editor.view, plainTextPaste(YOUTUBE_URL), null),
		);
		return { editor, before, handled: Boolean(handled) };
	};

	test("the comment editor, which has no video block, leaves the paste to the default text paste", () => {
		const { editor, before, handled } = pasteAtCursor([...getSimpleExtensions(), Document, Link]);

		expect(editor.schema.nodes.video).toBeUndefined();
		expect(handled).toBe(false);
		expect(editor.state.doc.eq(before)).toBe(true);
	});

	test("the article editor inserts a video block", () => {
		const { editor, handled } = pasteAtCursor([...getExtensions(), Document]);

		const videos: string[] = [];
		editor.state.doc.descendants((node) => {
			if (node.type.name === "video") videos.push(node.attrs.path);
		});
		expect(handled).toBe(true);
		expect(videos).toEqual([YOUTUBE_URL]);
	});
});
