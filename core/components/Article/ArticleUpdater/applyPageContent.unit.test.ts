import Controllers from "@ext/markdown/elements/controllers/controllers";
import CopyArticles from "@ext/markdown/elements/copyArticles/copyArticles";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import { Editor, type JSONContent } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import applyPageContent from "./applyPageContent";

const paragraph = (text?: string): JSONContent => ({
	type: "paragraph",
	...(text ? { content: [{ type: "text", text }] } : {}),
});
const article = (...body: JSONContent[]): JSONContent => ({ type: "doc", content: [paragraph("Templated"), ...body] });

/** An article made from a template, as the article editor has it: its template controller is on. */
const templateArticleEditor = (content: JSONContent) => {
	const element = document.createElement("div");
	document.body.append(element);
	return new Editor({
		element,
		content,
		extensions: [
			Document.extend({ content: "paragraph block+" }),
			Paragraph,
			Text,
			CopyArticles,
			Controllers.configure({ editable: true }),
		],
	});
};

describe("Content a page read puts into the open editor", () => {
	test("fills a template article, which lets no typing outside its fields through", () => {
		const editor = templateArticleEditor(article(paragraph()));
		editor.commands.insertContentAt(editor.state.doc.content.size - 1, "typed");
		expect(editor.state.doc.textContent).toBe("Templated");

		applyPageContent(editor, article(paragraph("Instruction template text")));

		expect(editor.state.doc.textContent).toBe("TemplatedInstruction template text");
		editor.destroy();
	});

	test("does not look like user input", () => {
		const editor = templateArticleEditor(article(paragraph()));
		const onUpdate = jest.fn();
		editor.on("update", onUpdate);

		applyPageContent(editor, article(paragraph("Instruction template text")));

		expect(onUpdate).not.toHaveBeenCalled();
		editor.destroy();
	});
});
