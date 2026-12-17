import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import MarkdownParser from "@ext/markdown/core/Parser/Parser";

const parser = new MarkdownParser();
const formatter = new MarkdownFormatter();

const md = (...lines: string[]) => lines.join("\n");

const format = async (markdown: string) => {
	const { tree } = await parser.parse(markdown);
	return formatter.render(tree);
};

describe("Markdown table fractional column widths (#1061)", () => {
	test("XML table with fractional col widths formats into readable Markdown and round-trips", async () => {
		const input = md(
			'<table header="row"><colgroup><col width="140.053"/><col width="124.053"/><col width="153"/></colgroup>',
			"<tr>",
			"<td>",
			"",
			"**Направление**",
			"",
			"</td>",
			"<td>",
			"",
			"**Площадка**",
			"",
			"</td>",
			"<td>",
			"",
			"**Бренд**",
			"",
			"</td>",
			"</tr>",
			"<tr>",
			"<td>",
			"",
			"Поиск",
			"",
			"</td>",
			"<td>",
			"",
			"Маркет",
			"",
			"</td>",
			"<td>",
			"",
			"Да",
			"",
			"</td>",
			"</tr>",
			"</table>",
		);
		const expected = md(
			"| **Направление** {width=140px} | **Площадка** {width=124px} | **Бренд** {width=153px} |",
			"|---|---|---|",
			"| Поиск | Маркет | Да |",
		);

		const firstPass = await format(input);
		expect(firstPass).toBe(expected);

		const secondPass = await format(firstPass);
		expect(secondPass).toBe(expected);

		const parsed = await parser.parse(firstPass);
		const headerCells = parsed.tree.content?.[0]?.content?.[0]?.content ?? [];
		expect(headerCells.map((cell) => cell.attrs?.colwidth)).toEqual([[140], [124], [153]]);
	});

	test("already-escaped fractional column widths in a header heal back into column widths", async () => {
		const broken = md(
			"| **Дата** \\{width=114.882px} | **Показы** \\{width=95.0526px} | **Бренд** {width=153px} |",
			"|---|---|---|",
			"| 2026-10-27 | 12 | Да |",
		);
		const expected = md(
			"| **Дата** {width=115px} | **Показы** {width=95px} | **Бренд** {width=153px} |",
			"|---|---|---|",
			"| 2026-10-27 | 12 | Да |",
		);

		expect(await format(broken)).toBe(expected);
		expect(await format(expected)).toBe(expected);

		const parsed = await parser.parse(broken);
		const headerCells = parsed.tree.content?.[0]?.content?.[0]?.content ?? [];
		expect(headerCells.map((cell) => cell.attrs?.colwidth)).toEqual([[115], [95], [153]]);
	});

	test("un-escaped fractional column widths in a Markdown table header parse as colwidth", async () => {
		const input = md("| **Дата** {width=114.882px} | Показы |", "|---|---|", "| 2026-10-27 | 12 |");
		const expected = md("| **Дата** {width=115px} | Показы |", "|---|---|", "| 2026-10-27 | 12 |");

		expect(await format(input)).toBe(expected);
		expect(await format(expected)).toBe(expected);
	});

	test("zero and sub-pixel widths are not written as invalid width markers", async () => {
		const input = md("| А {width=0.4px} | Б {width=0px} |", "|---|---|", "| 1 | 2 |");
		const parsed = await parser.parse(input);
		const headerRow = parsed.tree.content?.[0]?.content?.[0];
		expect(headerRow?.content?.[0]?.attrs?.colwidth).toBeNull();
		expect(headerRow?.content?.[1]?.attrs?.colwidth).toBeNull();
	});

	test("image width inside a header cell stays on the image and is not stolen as column width", async () => {
		const input = md("| ![схема](https://example.com/a.png){width=180px} | Б |", "|---|---|", "| 1 | 2 |");
		const parsed = await parser.parse(input);
		const headerRow = parsed.tree.content?.[0]?.content?.[0];
		expect(headerRow?.content?.[0]?.attrs?.colwidth).toBeNull();
	});
});
