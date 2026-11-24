import MarkdownParser from "@ext/markdown/core/Parser/Parser";
import CustomListItem from "@ext/markdown/elements/list/edit/models/listItem/model/listItem";
import CustomOrderList from "@ext/markdown/elements/list/edit/models/orderList/model/customOrderList";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import { isMarkdownText } from "@ext/markdown/elements/pasteMarkdown/logic/handlePasteMarkdown";
import { Editor, type JSONContent } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";

const createEditor = (content?: JSONContent) =>
	new Editor({
		element: document.createElement("div"),
		content,
		extensions: [Document, Paragraph, Text, CustomListItem, CustomOrderList],
	});

const paragraph = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });
const item = (text: string): JSONContent => ({ type: "listItem", content: [paragraph(text)] });

/** Правило ввода живет в handleTextInput; insertContent его не зовет. Пробел набирается как в редакторе. */
const typeSpaceAtCursor = (editor: Editor) => {
	const pos = editor.state.selection.from;
	const insertSpace = () => editor.state.tr.insertText(" ", pos, pos);
	const handled = editor.view.someProp("handleTextInput", (handler) =>
		handler(editor.view, pos, pos, " ", insertSpace),
	);
	if (!handled) editor.view.dispatch(insertSpace());
	return Boolean(handled);
};

describe("Ordered list start number domain in the editor", () => {
	test.each([
		["past the domain", '<ol start="1000000000"><li>a</li></ol>', 999999999],
		["negative", '<ol start="-1"><li>a</li></ol>', 0],
	])("pasted HTML list %s is clamped into the domain", (_, html, start) => {
		const editor = createEditor();
		editor.commands.insertContent(html);
		expect(editor.getJSON().content[0]).toMatchObject({ type: "orderedList", attrs: { start } });
	});

	test("typing `7. ` starts a list at 7", () => {
		const editor = createEditor({ type: "doc", content: [paragraph("7.")] });
		editor.commands.focus("end");
		expect(typeSpaceAtCursor(editor)).toBe(true);
		expect(editor.getJSON().content[0]).toMatchObject({ type: "orderedList", attrs: { start: 7 } });
	});

	test("a marker longer than nine digits stays text", () => {
		const editor = createEditor({ type: "doc", content: [paragraph("1234567890.")] });
		editor.commands.focus("end");
		expect(typeSpaceAtCursor(editor)).toBe(false);
		expect(editor.getJSON().content[0]).toEqual(paragraph("1234567890. "));
	});

	test("typing `4. ` right under a list 1–3 joins the list", () => {
		const editor = createEditor({
			type: "doc",
			content: [
				{ type: "orderedList", attrs: { start: 1 }, content: [item("a"), item("b"), item("c")] },
				paragraph("4."),
			],
		});
		editor.commands.focus("end");
		expect(typeSpaceAtCursor(editor)).toBe(true);
		const [list, ...rest] = editor.getJSON().content;
		expect(rest).toHaveLength(0);
		expect(list.attrs.start).toBe(1);
		expect(list.content).toHaveLength(4);
	});

	test("pasted text with a marker past the domain is markdown that parses as a paragraph", async () => {
		expect(isMarkdownText("1000000000. a")).toBe(true);
		const tree = await new MarkdownParser().editParse("1000000000. a");
		expect(tree.content[0].type).toBe("paragraph");
	});
});
