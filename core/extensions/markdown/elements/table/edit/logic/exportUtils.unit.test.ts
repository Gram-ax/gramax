import type { Tag } from "@ext/markdown/core/render/logic/Markdoc";
import { aggregateTable } from "@ext/markdown/elements/table/edit/logic/exportUtils";
import type { JSONContent } from "@tiptap/core";

jest.mock("@ext/localization/locale/translate", () => (key: string) => key);

const cell = (text: string, aggregation: string | null = null): JSONContent => ({
	type: "tableCell",
	attrs: { aggregation, colspan: 1 },
	content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const footerTexts = (row: JSONContent) =>
	row.content.map((cell) => ((cell.content[0] as unknown as Tag).children[0] as string) ?? "");

describe("aggregateTable", () => {
	test("leaves the footer cell of a column with an unknown aggregation method empty", () => {
		const rows: JSONContent[] = [
			{ type: "tableRow", content: [cell("1", "rs"), cell("1", "sum")] },
			{ type: "tableRow", content: [cell("2"), cell("2")] },
		];

		aggregateTable(rows);

		expect(rows).toHaveLength(3);
		expect(footerTexts(rows[2])).toEqual(["", "editor.table.aggregation.methods.sum.name: 3"]);
	});
});
