import { parseTsvTable, tableToTsv } from "@ext/markdown/elements/table/logic/tableTsv";
import { Schema } from "@tiptap/pm/model";

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: { group: "block", content: "text*" },
		table: { group: "block", content: "tableRow+" },
		tableRow: { content: "tableCell+" },
		tableCell: { content: "block+" },
		text: {},
	},
});

const cell = (...lines: string[]) =>
	schema.nodes.tableCell.create(
		null,
		lines.map((line) => schema.nodes.paragraph.create(null, line ? schema.text(line) : null)),
	);
const table = (...rows: ReturnType<typeof cell>[][]) =>
	schema.nodes.table.create(
		null,
		rows.map((cells) => schema.nodes.tableRow.create(null, cells)),
	);

describe("tableToTsv", () => {
	test("cells are separated by tabs and rows by line breaks", () => {
		expect(tableToTsv(table([cell("a"), cell("b")], [cell(""), cell("d")]))).toBe("a\tb\n\td");
	});

	test("a cell with a tab, a line break or a quote is quoted the way spreadsheets do", () => {
		expect(tableToTsv(table([cell("x\ty"), cell("two", "lines")], [cell('say "hi"'), cell("z")]))).toBe(
			'"x\ty"\t"two\nlines"\n"say ""hi"""\tz',
		);
	});
});

describe("parseTsvTable", () => {
	test("reads what tableToTsv writes", () => {
		const tsv = tableToTsv(table([cell("x\ty"), cell("two", "lines")], [cell('say "hi"'), cell("")]));

		expect(parseTsvTable(tsv)).toEqual([
			["x\ty", "two\nlines"],
			['say "hi"', ""],
		]);
	});

	test("reads Excel's CRLF rows and trailing line break", () => {
		expect(parseTsvTable("a\tb\r\nc\td\r\n")).toEqual([
			["a", "b"],
			["c", "d"],
		]);
	});

	test.each([
		["no tabs", "a\nb"],
		["one row", "a\tb\n"],
		["a single quoted column", '"a\tb"\n"c\td"'],
		["rows of different width", "a\tb\nc\td\te"],
		["every line indented with a tab", "\tfoo\n\tbar"],
		["an unclosed quote", '"a\tb\nc\td'],
		["text right after a closing quote", '"a" b\tc\nd\te'],
		["empty text", ""],
	])("is null for %s", (_, text) => {
		expect(parseTsvTable(text)).toBeNull();
	});
});
