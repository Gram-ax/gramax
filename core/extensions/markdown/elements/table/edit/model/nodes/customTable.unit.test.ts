import getExtensions from "@ext/markdown/core/edit/logic/getExtensions";
import { Editor, type JSONContent } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import { CellSelection } from "prosemirror-tables";

let editor: Editor;

const paragraph = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });

const open = (rows: string[][]) => {
	editor = new Editor({
		element: document.createElement("div"),
		content: {
			type: "doc",
			content: [
				{
					type: "table",
					content: rows.map((row) => ({
						type: "tableRow",
						content: row.map((cell) => ({ type: "tableCell", content: [paragraph(cell)] })),
					})),
				},
				paragraph("after"),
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

const select = (selection: (doc: Editor["state"]["doc"]) => CellSelection) =>
	editor.view.dispatch(editor.state.tr.setSelection(selection(editor.state.doc)));

const press = (key: string) =>
	editor.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));

const rows = () => {
	const result: string[][] = [];
	editor.state.doc.firstChild.forEach((row) => {
		const cells: string[] = [];
		row.forEach((cell) => cells.push(cell.textContent));
		result.push(cells);
	});
	return result;
};

const grid = [
	["a", "b", "c"],
	["d", "e", "f"],
	["g", "h", "i"],
];

describe("deleting a selected table row or column by key", () => {
	test("Backspace removes a selected row", () => {
		open(grid);
		select((doc) => CellSelection.rowSelection(doc.resolve(cellPos("d")), doc.resolve(cellPos("f"))));

		press("Backspace");

		expect(rows()).toEqual([
			["a", "b", "c"],
			["g", "h", "i"],
		]);
	});

	test("Delete removes a selected column", () => {
		open(grid);
		select((doc) => CellSelection.colSelection(doc.resolve(cellPos("b")), doc.resolve(cellPos("h"))));

		press("Delete");

		expect(rows()).toEqual([
			["a", "c"],
			["d", "f"],
			["g", "i"],
		]);
	});

	test("Backspace on a partial cell selection clears the cells but keeps the structure", () => {
		open(grid);
		select((doc) => CellSelection.create(doc, cellPos("a"), cellPos("e")));

		press("Backspace");

		expect(rows()).toEqual([
			["", "", "c"],
			["", "", "f"],
			["g", "h", "i"],
		]);
	});

	test("Backspace on the whole table still removes the table", () => {
		open(grid);
		select((doc) => CellSelection.create(doc, cellPos("a"), cellPos("i")));

		press("Backspace");

		expect(editor.state.doc.firstChild.type.name).not.toBe("table");
	});
});
