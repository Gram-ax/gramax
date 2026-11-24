import MarkdownParser from "@ext/markdown/core/Parser/Parser";
import type { JSONContent } from "@tiptap/core";

jest.mock("react", () => ({ ...jest.requireActual("react"), useLayoutEffect: jest.requireActual("react").useEffect }));

const childTypes = (node: JSONContent) => (node.content ?? []).map((child) => child.type);

describe("A tag left open ends with the element that holds it", () => {
	beforeAll(() => {
		global.ResizeObserver = jest.fn().mockImplementation(() => ({
			observe: jest.fn(),
			unobserve: jest.fn(),
			disconnect: jest.fn(),
		}));
	});

	test("an unclosed <div> in a table cell keeps every row and cell in its place", async () => {
		const content = ["|  |  |  |", "|---|---|---|", '| <div id="..."> |  |  |', "|  |  |  |", ""].join("\n");

		const { editTree } = await new MarkdownParser().parse(content);

		const [table] = editTree.content;
		expect(childTypes(table)).toEqual(["tableRow", "tableRow", "tableRow"]);
		for (const row of table.content) {
			expect(childTypes(row)).toEqual(["tableCell", "tableCell", "tableCell"]);
			for (const cell of row.content)
				expect(childTypes(cell)).not.toContainEqual(expect.stringMatching(/^table/));
		}
	});

	test("an unclosed <div> in a note does not pull the text after the note into it", async () => {
		const content = [":::note", "", 'Текст <div id="x">', "", ":::", "", "После", ""].join("\n");

		const { editTree } = await new MarkdownParser().parse(content);

		expect(childTypes(editTree)).toEqual(["note", "paragraph"]);
		expect(JSON.stringify(editTree.content[1])).toContain("После");
	});
});
