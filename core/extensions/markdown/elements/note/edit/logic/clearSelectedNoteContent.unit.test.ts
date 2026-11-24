import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import getExtensions from "@ext/markdown/core/edit/logic/getExtensions";
import ElementGroups from "@ext/markdown/core/element/ElementGroups";
import MarkdownParser from "@ext/markdown/core/Parser/Parser";
import Comment from "@ext/markdown/elements/comment/edit/model/comment";
import { Editor, type JSONContent } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import { Selection, TextSelection } from "@tiptap/pm/state";

const parser = new MarkdownParser();
const formatter = new MarkdownFormatter();
const title: JSONContent = { type: "paragraph", content: [{ type: "text", text: "Title" }] };

const lines = (...rows: string[]) => rows.join("\n");
const note = (...body: string[]) => lines("before", "", "<note>", "", ...body, "", "</note>", "", "after");

let editor: Editor;

const open = async (markdown: string) => {
	const tree = await parser.editParse(markdown);
	editor = new Editor({
		element: document.createElement("div"),
		extensions: [...getExtensions(), Comment, Document.extend({ content: `paragraph ${ElementGroups.block}+` })],
		content: { type: "doc", content: [title, ...tree.content] },
	});
};

const selectNoteContentBackwards = () => {
	const { doc } = editor.state;
	let notePos = -1;
	doc.descendants((node, pos) => {
		if (notePos < 0 && node.type.name === "note") notePos = pos;
		return notePos < 0;
	});
	const noteNode = doc.nodeAt(notePos);
	const start = Selection.findFrom(doc.resolve(notePos + 1), 1, true).from;
	const end = Selection.findFrom(doc.resolve(notePos + noteNode.nodeSize - 1), -1, true).to;
	editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(doc, end, start)));
};

const textPos = (text: string) => {
	let found = -1;
	editor.state.doc.descendants((node, pos) => {
		if (found < 0 && node.isText && node.text.includes(text)) found = pos + node.text.indexOf(text);
		return found < 0;
	});
	return found;
};

const selectBackwards = (first: string, last: string) => {
	const tr = editor.state.tr;
	editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, textPos(last) + last.length, textPos(first))));
};

const press = (shortcut: string) => {
	const [key, modifier] = shortcut.split("+").reverse();
	const init = { key, shiftKey: modifier === "Shift", ctrlKey: modifier === "Ctrl", bubbles: true, cancelable: true };
	editor.view.dom.dispatchEvent(new KeyboardEvent("keydown", init));
};

const markdown = () => formatter.render({ type: "doc", content: editor.state.doc.toJSON().content.slice(1) });

afterEach(() => editor.destroy());

describe("Deleting the whole selected content of a note", () => {
	const emptyNote = lines("before", "", ":::note", "", ":::", "", "after");

	test("keeps an empty note when the note holds only text", async () => {
		await open(note("Key", "", "text"));
		selectNoteContentBackwards();
		press("Backspace");
		expect(await markdown()).toBe(emptyNote);
	});

	test.each(["Backspace", "Delete", "Shift+Backspace", "Ctrl+Backspace", "Ctrl+Delete"])(
		"keeps an empty note when the note ends with a list (%s)",
		async (key) => {
			await open(note("Key", "", "- a", "- b"));
			selectNoteContentBackwards();
			press(key);
			expect(await markdown()).toBe(emptyNote);
			expect(editor.state.selection.$from.node(-1).type.name).toBe("note");
		},
	);

	test("keeps an empty note when the note holds only a list", async () => {
		await open(note("- a", "- b"));
		selectNoteContentBackwards();
		press("Backspace");
		expect(await markdown()).toBe(emptyNote);
	});

	test("keeps an outer note that starts with a nested note", async () => {
		await open(
			lines(
				"before",
				"",
				"<note>",
				"",
				"<note>",
				"",
				"inner",
				"",
				"</note>",
				"",
				"- first",
				"- last",
				"",
				"</note>",
				"",
				"after",
			),
		);
		selectBackwards("inner", "last");
		press("Backspace");
		expect(await markdown()).toBe(emptyNote);
	});

	test("deletes only the selected text when a horizontal rule ends the note", async () => {
		await open(note("text", "", "***"));
		selectBackwards("text", "text");
		press("Backspace");
		const result = await markdown();
		expect(result).toContain(":::note");
		expect(editor.state.doc.child(2).lastChild.type.name).toBe("horizontal_rule");
		expect(result).not.toContain("text");
	});

	test("clears only the inner note when it is the whole content of the outer one", async () => {
		await open(lines("<note>", "", "<note>", "", "line", "", "- first", "- last", "", "</note>", "", "</note>"));
		selectBackwards("line", "last");
		press("Backspace");
		const outer = editor.state.doc.child(1);
		expect(outer.type.name).toBe("note");
		expect(outer.childCount).toBe(1);
		expect(outer.firstChild.type.name).toBe("note");
		expect(outer.textContent).toBe("");
	});

	test("keeps the title slot of a note with a title", async () => {
		await open(lines('<note title="Head">', "", "line", "", "- first", "- last", "", "</note>"));
		const selected = editor.state.doc.child(1);
		expect(selected.firstChild.type.name).toBe("noteTitle");
		selectBackwards("Head", "last");
		press("Backspace");
		const result = editor.state.doc.child(1);
		expect(result.type.name).toBe("note");
		expect(result.firstChild.type.name).toBe("noteTitle");
		expect(result.textContent).toBe("");
		expect(editor.state.selection.$from.parent.type.name).toBe("paragraph");
	});
});
