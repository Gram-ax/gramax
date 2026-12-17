import getExtensions from "@ext/markdown/core/edit/logic/getExtensions";
import Comment from "@ext/markdown/elements/comment/edit/model/comment";
import { Editor, type JSONContent } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import { TextSelection } from "@tiptap/pm/state";

const p = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });
const item = (...content: JSONContent[]): JSONContent => ({ type: "listItem", content });
const bullets = (...items: JSONContent[]): JSONContent => ({ type: "bulletList", content: items });
const note = (...content: JSONContent[]): JSONContent => ({ type: "note", content });

let editor: Editor;

const open = (content: JSONContent[], editable = true) => {
	editor = new Editor({
		element: document.createElement("div"),
		content: { type: "doc", content },
		extensions: [...getExtensions(), Comment, Document],
		editable,
	});
};

const putCursorInto = (text: string) => {
	let pos = -1;
	editor.state.doc.descendants((node, at) => {
		if (node.isText && node.text === text) pos = at + 1;
	});
	editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, pos)));
};

/** Whether the browser is kept from running its own Tab, which moves the focus out of the article. */
const pressTab = (shiftKey = false) => {
	const event = new KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true });
	editor.view.dom.dispatchEvent(event);
	return event.defaultPrevented;
};

afterEach(() => editor?.destroy());

describe("Tab does not move the focus out of the article", () => {
	test.each([
		["the first item of a top-level list", [bullets(item(p("first")), item(p("second")))], "first"],
		[
			"the first item of a nested list",
			[bullets(item(p("parent"), bullets(item(p("child")), item(p("next")))))],
			"child",
		],
		["a paragraph inside a note", [note(p("inside"))], "inside"],
	])("Tab in %s", (_, content, text) => {
		open(content);
		putCursorInto(text);
		const before = editor.getJSON();

		expect(pressTab()).toBe(true);
		expect(editor.getJSON()).toEqual(before);
	});

	test("Shift-Tab in a top-level paragraph", () => {
		open([p("para")]);
		putCursorInto("para");

		expect(pressTab(true)).toBe(true);
		expect(editor.getJSON()).toEqual({ type: "doc", content: [p("para")] });
	});

	test("Tab in a later item still nests it under the previous one", () => {
		open([bullets(item(p("first")), item(p("second")))]);
		putCursorInto("second");

		expect(pressTab()).toBe(true);
		expect(editor.getJSON().content).toMatchObject([bullets(item(p("first"), bullets(item(p("second")))))]);
	});

	test("a read-only article leaves Tab to the browser", () => {
		open([bullets(item(p("first")))], false);
		putCursorInto("first");

		expect(pressTab()).toBe(false);
	});
});
