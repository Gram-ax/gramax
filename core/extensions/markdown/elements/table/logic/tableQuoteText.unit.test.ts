import getExtensions from "@ext/markdown/core/edit/logic/getExtensions";
import { cellSelectionToQuoteText } from "@ext/markdown/elements/table/logic/tableQuoteText";
import { Editor, type JSONContent } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import { CellSelection } from "prosemirror-tables";

let editor: Editor;

const paragraph = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });

type CellSpec = string | { paragraphs: string[]; colspan?: number; rowspan?: number };

const cell = (spec: CellSpec): JSONContent =>
	typeof spec === "string"
		? { type: "tableCell", content: [paragraph(spec)] }
		: {
				type: "tableCell",
				attrs: { colspan: spec.colspan ?? 1, rowspan: spec.rowspan ?? 1 },
				content: spec.paragraphs.map(paragraph),
			};

const open = (rows: CellSpec[][]) => {
	editor = new Editor({
		element: document.createElement("div"),
		content: {
			type: "doc",
			content: [
				{ type: "table", content: rows.map((row) => ({ type: "tableRow", content: row.map(cell) })) },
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

const quote = (anchor: string, head: string) => {
	const { doc } = editor.state;
	return cellSelectionToQuoteText(CellSelection.create(doc, cellPos(anchor), cellPos(head)));
};

const grid = [
	["a", "b", "c"],
	["d", "e", "f"],
	["g", "h", "i"],
];

describe("cellSelectionToQuoteText", () => {
	test("only the selected cells are quoted, a tab between cells and a line break between rows", () => {
		open(grid);

		expect(quote("b", "f")).toBe("b\tc\ne\tf");
	});

	test("the whole table is quoted", () => {
		open(grid);

		expect(quote("a", "i")).toBe("a\tb\tc\nd\te\tf\ng\th\ti");
	});

	test("a merged cell keeps the columns and rows of the others in place", () => {
		open([
			[
				{ paragraphs: ["wide"], colspan: 2 },
				{ paragraphs: ["tall"], rowspan: 2 },
			],
			["d", "e"],
		]);

		expect(quote("d", "tall")).toBe("wide\t\ttall\nd\te\t");
	});

	test("paragraphs inside a cell stay on its row", () => {
		open([
			["a", "x"],
			[{ paragraphs: ["one", "two"] }, "y"],
		]);

		expect(quote("a", "y")).toBe("a\tx\none two\ty");
	});
});
