import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import getExtensions from "@ext/markdown/core/edit/logic/getExtensions";
import ElementGroups from "@ext/markdown/core/element/ElementGroups";
import MarkdownParser from "@ext/markdown/core/Parser/Parser";
import Comment from "@ext/markdown/elements/comment/edit/model/comment";
import { Editor, type JSONContent } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import { TextSelection } from "@tiptap/pm/state";

const CARET = "‸";
const parser = new MarkdownParser();
const formatter = new MarkdownFormatter();
const title: JSONContent = { type: "paragraph", content: [{ type: "text", text: "Title" }] };

const lines = (...rows: string[]) => rows.join("\n");

let editor: Editor;

const open = async (markdown: string) => {
	const tree = await parser.editParse(markdown);
	editor = new Editor({
		element: document.createElement("div"),
		extensions: [...getExtensions(), Comment, Document.extend({ content: `paragraph ${ElementGroups.block}+` })],
		content: { type: "doc", content: [title, ...tree.content] },
	});

	let caret = -1;
	editor.state.doc.descendants((node, pos) => {
		if (caret < 0 && node.isText && node.text.includes(CARET)) caret = pos + node.text.indexOf(CARET);
	});
	const tr = editor.state.tr.delete(caret, caret + CARET.length);
	editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, caret)));
};

const pressBackspace = () =>
	editor.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true }));

const markdownWithCaret = () => {
	const { content } = editor.state.tr.insertText(CARET, editor.state.selection.head).doc.toJSON();
	return formatter.render({ type: "doc", content: content.slice(1) });
};

afterEach(() => editor.destroy());

describe("Backspace at the start of a list item", () => {
	test("turns the item into a paragraph of the previous item", async () => {
		await open(lines("- a", "- ‸b", "- c"));
		pressBackspace();
		expect(await markdownWithCaret()).toBe(lines("- a", "", "  ‸b", "- c"));
	});

	test("a second Backspace joins that paragraph to the line above", async () => {
		await open(lines("- a", "- ‸b", "- c"));
		pressBackspace();
		pressBackspace();
		expect(await markdownWithCaret()).toBe(lines("- a‸b", "- c"));
	});

	test("keeps the text at its level when the previous item has nested items", async () => {
		await open(lines("- a", "  - a1", "- ‸b", "- c"));
		pressBackspace();
		expect(await markdownWithCaret()).toBe(lines("- a", "  - a1", "", "  ‸b", "- c"));
	});

	test("after nested items, a second Backspace joins the paragraph to the last nested line", async () => {
		await open(lines("- a", "  - a1", "- ‸b", "- c"));
		pressBackspace();
		pressBackspace();
		expect(await markdownWithCaret()).toBe(lines("- a", "  - a1‸b", "- c"));
	});

	test("keeps an ordered list counting", async () => {
		await open(lines("1. a", "2. ‸b", "3. c"));
		pressBackspace();
		expect(await markdownWithCaret()).toBe(lines("1. a", "", "   ‸b", "2. c"));
	});

	test("drops the checkbox of a task item", async () => {
		await open(lines("- [ ] a", "- [x] ‸b"));
		pressBackspace();
		expect(await markdownWithCaret()).toBe(lines("- [ ] a", "", "  ‸b"));
	});

	test("keeps the nested items of the item under its paragraph", async () => {
		await open(lines("- a", "- ‸b", "  - b1"));
		pressBackspace();
		expect(await markdownWithCaret()).toBe(lines("- a", "", "  ‸b", "  - b1"));
	});

	test("turns the first nested item into a paragraph of the parent item", async () => {
		await open(lines("- a", "  - ‸a1", "  - a2"));
		pressBackspace();
		expect(await markdownWithCaret()).toBe(lines("- a", "", "  ‸a1", "  - a2"));
	});

	test("brings the nested items of the first nested item into the list that follows", async () => {
		await open(lines("- a", "  - ‸a1", "    - a11", "  - a2"));
		pressBackspace();
		expect(await markdownWithCaret()).toBe(lines("- a", "", "  ‸a1", "  - a11", "  - a2"));
	});

	test("puts the item after a code block of the previous item, not into the code", async () => {
		await open(lines("- a", "", "  ```", "  code", "  ```", "- ‸b"));
		pressBackspace();
		expect(await markdownWithCaret()).toBe(lines("- a", "", "  ```", "  code", "  ```", "", "  ‸b"));
	});

	test("turns an empty item into an empty line of the previous item, the next Backspace removes it", async () => {
		await open(lines("- a", "- ‸", "- c"));
		pressBackspace();
		expect(await markdownWithCaret()).toBe(lines("- a", "", "  ‸", "- c"));
		pressBackspace();
		expect(await markdownWithCaret()).toBe(lines("- a‸", "- c"));
	});

	test("turns the first item of a list into a paragraph before the list", async () => {
		await open(lines("Para", "", "- ‸a", "- b"));
		pressBackspace();
		expect(await markdownWithCaret()).toBe(lines("Para", "", "‸a", "", "- b"));
	});

	test("brings the nested items of the first item into the rest of the list", async () => {
		await open(lines("Para", "", "- ‸a", "  - a1", "- b"));
		pressBackspace();
		expect(await markdownWithCaret()).toBe(lines("Para", "", "‸a", "", "- a1", "- b"));
	});
});

describe("Backspace at the start of a block after a list", () => {
	test("joins a paragraph after the list to the last line of the list", async () => {
		await open(lines("- a", "- b", "", "‸P"));
		pressBackspace();
		expect(await markdownWithCaret()).toBe(lines("- a", "- b‸P"));
	});

	test("joins a paragraph after nested items to the last nested line", async () => {
		await open(lines("- a", "  - a1", "", "  ‸more"));
		pressBackspace();
		expect(await markdownWithCaret()).toBe(lines("- a", "  - a1‸more"));
	});
});
