import { getParserTestData } from "@ext/markdown/core/Parser/test/getParserTestData";

type Node = { type: string; attrs?: Record<string, unknown>; content?: Node[]; text?: string };

const parse = async (markdown: string) => {
	const { parser, parseContext } = await getParserTestData();
	const content = await parser.parse(markdown, parseContext, "requestURL.com");
	return (content.tree as unknown as Node).content?.[0];
};

const cellTexts = (row: Node) =>
	row.content.map((cell) =>
		cell.content
			.flatMap((block) => block.content ?? [])
			.map((inline) => inline.text ?? "")
			.join(""),
	);

describe("xml table markdown", () => {
	it("parses a table written with several tags on one line", async () => {
		const table = await parse(`<table><tr><td>a</td><td>b</td></tr></table>\n`);

		expect(table.type).toBe("table");
		expect(table.content).toHaveLength(1);
		expect(cellTexts(table.content[0])).toEqual(["a", "b"]);
	});

	it("keeps colgroup widths when the opening tag shares its line with the colgroup", async () => {
		const table = await parse(
			`<table header="both"><colgroup><col width="180" /><col width="220" /></colgroup>\n<tr><td>a</td><td>b</td></tr>\n</table>\n`,
		);

		expect(table.attrs.header).toBe("both");
		expect(table.content[0].content.map((cell) => cell.attrs.colwidth)).toEqual([[180], [220]]);
	});

	// gh#944: rowspan plus a colspan cell whose content is indented past a blank line used to
	// throw out of the token transform and leave the article stuck on the loading spinner.
	it("parses merged cells next to an indented multi-paragraph cell", async () => {
		const table =
			await parse(`<table header="both"><colgroup><col width="180" /><col width="220" /><col /></colgroup>
  <tr><td>Группа</td><td>Элемент</td><td>Пример</td></tr>
  <tr><td rowspan="2">Inline</td><td>Код</td><td>\`const value = 42\`</td></tr>
  <tr><td>Выделение</td><td>**Важный текст**</td></tr>
  <tr><td>Block</td><td colspan="2">Объединённая ячейка</td></tr>
  <tr>
    <td>Многоабзацная</td>
    <td colspan="2">
      Первый абзац ячейки.

      Второй абзац той же ячейки.
    </td>
  </tr>
</table>
`);

		expect(table.type).toBe("table");
		expect(table.content).toHaveLength(5);
		expect(table.content[1].content[0].attrs.rowspan).toBe(2);
		expect(table.content[3].content[1].attrs.colspan).toBe(2);
		// The indented lines are a Markdown code block; the row keeps them instead of failing.
		expect(JSON.stringify(table.content[4])).toContain("Второй абзац той же ячейки");
	});

	// Earlier versions wrote an empty cell as blank lines and indented the table along with its list item.
	it("parses a table in a list item that has an empty cell", async () => {
		const list = await parse(
			[
				"* [ ] Task",
				"",
				'   <table header="row">',
				"   <tr>",
				"   <td>",
				"",
				"   ",
				"",
				"   </td>",
				"   <td>",
				"",
				"   Text",
				"",
				"   </td>",
				"   </tr>",
				"   </table>",
				"",
			].join("\n"),
		);

		const [paragraph, table] = list.content[0].content;
		expect(paragraph.content[0].text).toBe("Task");
		expect(table.type).toBe("table");
		expect(cellTexts(table.content[0])).toEqual(["", "Text"]);
	});

	it("survives a closing tag that has no opening tag", async () => {
		const { parser, parseContext } = await getParserTestData();

		await expect(parser.parse(`text\n\n</table>\n`, parseContext, "requestURL.com")).resolves.toBeDefined();
	});

	it.each([
		["- Parent", "  - Child", "<table>", null],
		["10. Parent", "    1. Child", '<table><colgroup><col width="180" /><col /></colgroup>', [180]],
	])("keeps a list and a hard break in a table nested under %s", async (parent, child, openTable, width) => {
		const indent = " ".repeat(child.lastIndexOf("Child"));
		const list = await parse(
			[
				parent,
				child,
				"",
				...[
					openTable,
					"  <tr>",
					"    <td>",
					"      - First item",
					"      - Second item",
					"    </td>",
					"    <td>",
					"      First line\\",
					"      Second line",
					"    </td>",
					"  </tr>",
					"  <tr><td>Other</td><td>Row</td></tr>",
					"</table>",
				].map((line) => indent + line),
			].join("\n"),
		);

		const table = list.content[0].content[1].content[0].content[1];
		expect(table.type).toBe("table");
		expect(table.content).toHaveLength(2);
		const [listCell, breakCell] = table.content[0].content;
		expect(listCell.content[0].type).toBe("bulletList");
		expect(listCell.content[0].content.map((item) => item.content[0].content[0].text)).toEqual([
			"First item",
			"Second item",
		]);
		expect(breakCell.content[0].content.map((inline) => inline.text ?? inline.type)).toEqual([
			"First line",
			"hard_break",
			"Second line",
		]);
		expect(cellTexts(table.content[1])).toEqual(["Other", "Row"]);
		expect(listCell.attrs.colwidth).toEqual(width);
	});
});
