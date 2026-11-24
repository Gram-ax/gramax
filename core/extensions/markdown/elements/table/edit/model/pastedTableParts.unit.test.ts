import getExtensions from "@ext/markdown/core/edit/logic/getExtensions";
import { Editor, type JSONContent } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { EditorView } from "@tiptap/pm/view";
import { CellSelection } from "prosemirror-tables";

// jsdom has no ClipboardEvent, and EditorView.pasteHTML creates one.
if (!globalThis.ClipboardEvent) {
	globalThis.ClipboardEvent = class extends Event {
		readonly clipboardData = null;
	} as unknown as typeof ClipboardEvent;
}

let editor: Editor;

const paragraph = (text?: string): JSONContent => ({
	type: "paragraph",
	...(text ? { content: [{ type: "text", text }] } : {}),
});

const open = () => {
	const element = document.createElement("div");
	document.body.append(element);
	editor = new Editor({
		element,
		content: {
			type: "doc",
			content: [
				paragraph(),
				{
					type: "table",
					content: [
						["Автор", "Фридман"],
						["Название", "Вы или хаос"],
					].map((row) => ({
						type: "tableRow",
						content: row.map((cell) => ({ type: "tableCell", content: [paragraph(cell)] })),
					})),
				},
			],
		},
		extensions: [...getExtensions(), Document],
	});
};

afterEach(() => editor?.destroy());

const cellPos = (text: string) => {
	let found = -1;
	editor.state.doc.descendants((node, pos) => {
		if (node.type.name === "tableCell" && node.textContent === text) found = pos;
		return found === -1;
	});
	return found;
};

const copyCells = (from: string, to: string) => {
	const selection = CellSelection.create(editor.state.doc, cellPos(from), cellPos(to));
	return editor.view.serializeForClipboard(selection.content()).dom.innerHTML;
};

const pasteAt = (pos: number, html: string) => {
	editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, pos)));
	editor.view.pasteHTML(html);
};

const topLevel = () => {
	const names: string[] = [];
	editor.state.doc.forEach((node) => names.push(node.type.name));
	return names;
};

describe("pasting cells copied from a table", () => {
	test("partial cell text copied from an external editor stays text outside a table", () => {
		open();
		const from = cellPos("Автор") + 3;
		const selection = TextSelection.create(editor.state.doc, from, from + 2);
		const externalView = new EditorView(null, {
			state: EditorState.create({ doc: editor.state.doc, selection }),
		});
		try {
			const copied = externalView.serializeForClipboard(selection.content()).dom;
			expect(copied.querySelector("table")).toBeNull();
			expect(copied.querySelector("p").textContent).toBe("вт");

			pasteAt(1, copied.innerHTML);

			expect(topLevel()).toEqual(["paragraph", "table"]);
			expect(editor.state.doc.firstChild.textContent).toBe("вт");
		} finally {
			externalView.destroy();
		}
	});

	test.each([
		["a cell", "Автор", "Автор"],
		["a row", "Фридман", "АвторФридман"],
		["the whole table", "Вы или хаос", "АвторФридманНазваниеВы или хаос"],
	])("into a paragraph outside a table inserts %s as a table", (_, lastCell, text) => {
		open();
		const copied = copyCells("Автор", lastCell);

		expect(() => pasteAt(1, copied)).not.toThrow();

		expect(topLevel()).toEqual(["table", "table"]);
		expect(editor.state.doc.firstChild.textContent).toBe(text);
	});

	test("into a cell of a table still fills its cells", () => {
		open();
		const copied = copyCells("Автор", "Автор");

		pasteAt(cellPos("Название") + 2, copied);

		expect(topLevel()).toEqual(["paragraph", "table"]);
		expect(editor.state.doc.lastChild.textContent).toBe("АвторФридманАвторВы или хаос");
	});
});
