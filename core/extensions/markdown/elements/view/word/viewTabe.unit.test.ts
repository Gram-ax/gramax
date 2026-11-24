/** biome-ignore-all lint/suspicious/noExplicitAny: it`s tests file */
import "@core/utils/asyncUtils";
import { getTableWithGrouping } from "@ext/markdown/elements/view/word/viewTabe";
import { type Property, PropertyTypes, type ViewRenderGroup } from "@ext/properties/models";

jest.mock("@dynamicImports/docx", () => {
	class Node {
		options: any;
		constructor(options: any) {
			this.options = options;
		}
	}
	const module = {
		Table: class extends Node {},
		TableRow: class extends Node {},
		TableCell: class extends Node {},
		Paragraph: class extends Node {},
		TextRun: class extends Node {},
		InternalHyperlink: class extends Node {},
		BorderStyle: { SINGLE: "single", NIL: "nil", NONE: "none" },
		WidthType: { DXA: "dxa", PERCENTAGE: "pct", AUTO: "auto" },
	};
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	return { __esModule: true, default: () => Promise.resolve(module) };
});

const status: Property = { id: "k3Fz9", name: "Статус", type: PropertyTypes.enum, style: null, values: ["Готово"] };

const data: ViewRenderGroup[] = [
	{
		group: ["Готово"],
		groupBy: status.id,
		articles: [{ title: "Статья", linkPath: "/a", itemPath: "a.md", resourcePath: "", otherProps: [] }],
	},
];

const cellText = (cell: any): string =>
	cell.options.children
		.flatMap((paragraph: any) => paragraph.options.children.map((run: any) => run.options.text))
		.join("");

describe("view table in Word export", () => {
	it("names the grouping column by the property name, not by its id", async () => {
		const table: any = await getTableWithGrouping(data, new Map(), [status.id], new Map([[status.id, status]]));

		const header = table.options.rows[0].options.children.map(cellText);

		expect(header[0]).toBe("Статус");
	});
});
