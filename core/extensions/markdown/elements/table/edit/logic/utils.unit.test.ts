import getExtensions from "@ext/markdown/core/edit/logic/getExtensions";
import {
	addColumn,
	addColumnRight,
	addRow,
	addRowDown,
	getFirstTdPosition,
	getHoveredData,
	getTableSizes,
} from "@ext/markdown/elements/table/edit/logic/utils";
import { Editor, type JSONContent } from "@tiptap/core";
import Document from "@tiptap/extension-document";

const tableFrom = (innerHTML: string): HTMLTableElement => {
	const table = document.createElement("table");
	table.innerHTML = innerHTML;
	return table;
};

describe("getTableSizes", () => {
	test("returns empty sizes for a table whose body has no data cell (only th)", () => {
		// A header-only / freshly-inserted table has a <tbody> but no <td> yet.
		// getCellContainer(tableBody) then does querySelector("td") -> null,
		// and reading .parentElement of null throws inside the ResizeObserver
		// callback (Bugsnag 6a4f419a).
		const table = tableFrom("<tbody><tr><th>Header</th></tr></tbody>");

		expect(() => getTableSizes(table)).not.toThrow();
		expect(getTableSizes(table)).toEqual({ cols: [], colIndexes: [], rowIndexes: [], rows: [] });
	});

	test("still measures a normal table with data cells", () => {
		const table = tableFrom("<tbody><tr><td>a</td><td>b</td></tr></tbody>");

		const { cols, rows } = getTableSizes(table);
		expect(cols).toHaveLength(2);
		expect(rows).toHaveLength(1);
	});

	test("leaves no column index to a deleted cell the diff draws as a widget", () => {
		const table = tableFrom('<tbody><tr><td>a</td><td class="ProseMirror-widget">old</td><td>b</td></tr></tbody>');

		expect(getTableSizes(table).colIndexes).toEqual([0, null, 1]);
	});
});

describe("getHoveredData", () => {
	const hover = (innerHTML: string, text: string) => {
		const table = tableFrom(innerHTML);
		const cell = Array.from(table.querySelectorAll("td")).find((td) => td.textContent === text);
		return getHoveredData({ target: cell, clientX: 0, clientY: 0 }, table);
	};

	test("counts a colspan cell before the hovered one as several columns", () => {
		const html =
			"<tbody><tr><td>a</td><td>b</td><td>c</td><td>d</td><td>e</td></tr>" +
			'<tr><td colspan="3">x</td><td>y</td><td>z</td></tr></tbody>';

		expect(hover(html, "y")).toEqual({ rowIndex: 1, cellIndex: 3 });
	});

	test("maps a column under a merged first-row cell to that cell's controls", () => {
		const html =
			'<tbody><tr><td colspan="3">h</td><td>i</td><td>j</td></tr>' +
			"<tr><td>1</td><td>2</td><td>3</td><td>4</td><td>5</td></tr></tbody>";

		expect(hover(html, "2")).toEqual({ rowIndex: 1, cellIndex: 0 });
		expect(hover(html, "4")).toEqual({ rowIndex: 1, cellIndex: 1 });
	});

	test("skips columns occupied by a rowspan cell from a row above", () => {
		const html =
			"<tbody><tr><td>a</td><td>b</td><td>c</td></tr>" +
			'<tr><td rowspan="2">p</td><td>q</td><td>r</td></tr>' +
			"<tr><td>s</td><td>t</td></tr></tbody>";

		expect(hover(html, "t")).toEqual({ rowIndex: 2, cellIndex: 2 });
	});

	test("does not count a deleted cell the diff draws as a widget", () => {
		const html =
			'<tbody><tr><td>a</td><td class="ProseMirror-widget">old</td><td>b</td></tr>' +
			'<tr><td>c</td><td class="ProseMirror-widget">old</td><td>d</td></tr></tbody>';

		expect(hover(html, "d")).toEqual({ rowIndex: 1, cellIndex: 1 });
	});
});

describe("adding a column from the table controls", () => {
	let editor: Editor;

	const paragraph = (text?: string): JSONContent => ({
		type: "paragraph",
		...(text ? { content: [{ type: "text", text }] } : {}),
	});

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
				],
			},
			extensions: [...getExtensions(), Document],
		});
		editor.commands.setTextSelection(editor.state.doc.content.size - 2);
	};

	const rows = () => {
		const result: string[][] = [];
		editor.state.doc.firstChild.forEach((row) => {
			const cells: string[] = [];
			row.forEach((cell) => cells.push(cell.textContent));
			result.push(cells);
		});
		return result;
	};

	afterEach(() => editor?.destroy());

	test("puts the cursor into the new column on the right", () => {
		open([
			["a", "b"],
			["c", "d"],
		]);

		addColumnRight(editor, getFirstTdPosition(editor.state.doc.firstChild, 1, 0));
		editor.commands.insertContent("X");

		expect(rows()).toEqual([
			["a", "X", "b"],
			["c", "", "d"],
		]);
	});

	test("puts the cursor into the new first column", () => {
		open([
			["a", "b"],
			["c", "d"],
		]);

		addColumn(editor, getFirstTdPosition(editor.state.doc.firstChild, 0, 0));
		editor.commands.insertContent("X");

		expect(rows()).toEqual([
			["X", "a", "b"],
			["", "c", "d"],
		]);
	});

	const firstCellOfRow = (index: number) => {
		let pos = 1;
		for (let i = 0; i < index; i++) pos += editor.state.doc.firstChild.child(i).nodeSize;
		return pos + 2;
	};

	test("puts the cursor into the new row below", () => {
		open([
			["a", "b"],
			["c", "d"],
		]);

		addRowDown(editor, firstCellOfRow(0));
		editor.commands.insertContent("X");

		expect(rows()).toEqual([
			["a", "b"],
			["X", ""],
			["c", "d"],
		]);
	});

	test("puts the cursor into the new row above", () => {
		open([
			["a", "b"],
			["c", "d"],
		]);

		addRow(editor, firstCellOfRow(1));
		editor.commands.insertContent("X");

		expect(rows()).toEqual([
			["a", "b"],
			["X", ""],
			["c", "d"],
		]);
	});
});
