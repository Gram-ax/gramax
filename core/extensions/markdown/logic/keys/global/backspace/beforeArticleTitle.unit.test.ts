import DocKeyboardShortcuts from "@ext/markdown/elements/article/edit/DocKeyboardShortcuts";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import { Editor, type JSONContent } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";

const paragraph = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });

const createEditor = (...content: JSONContent[]) => {
	const element = document.createElement("div");
	document.body.append(element);
	return new Editor({
		element,
		content: { type: "doc", content },
		extensions: [Document, Paragraph, Text, DocKeyboardShortcuts],
	});
};

const pressBackspace = (editor: Editor) =>
	editor.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true }));

describe("Backspace before the article title", () => {
	test("a document with a single top-level node takes Backspace without throwing", () => {
		const editor = createEditor(paragraph("Only node"));
		editor.commands.setTextSelection(1);

		expect(() => pressBackspace(editor)).not.toThrow();

		expect(editor.getJSON().content).toEqual([paragraph("Only node")]);
		editor.destroy();
	});

	test("the start of the body joins the body to the title", () => {
		const editor = createEditor(paragraph("Title"), paragraph("Body"));
		editor.commands.setTextSelection(8);

		pressBackspace(editor);

		expect(editor.getJSON().content).toEqual([paragraph("TitleBody")]);
		expect(editor.state.selection.from).toBe(6);
		editor.destroy();
	});
});
