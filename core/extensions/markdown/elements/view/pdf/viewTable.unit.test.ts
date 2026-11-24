/** biome-ignore-all lint/suspicious/noExplicitAny: it`s tests file */
import { getTableWithGrouping } from "@ext/markdown/elements/view/pdf/viewTable";
import type { pdfRenderContext } from "@ext/pdfExport/parseNodesPDF";
import { type Property, PropertyTypes, type ViewRenderGroup } from "@ext/properties/models";

const mockStatus: Property = { id: "k3Fz9", name: "Статус", type: PropertyTypes.enum, style: null, values: ["Готово"] };

jest.mock("@ext/properties/logic/grouping/getCatalogPropertyMap", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => new Map([[mockStatus.id, mockStatus]]),
}));

const data: ViewRenderGroup[] = [
	{
		group: ["Готово"],
		groupBy: mockStatus.id,
		articles: [{ title: "Статья", linkPath: "/a", itemPath: "a.md", resourcePath: "", otherProps: [] }],
	},
];

describe("view table in PDF export", () => {
	it("names the grouping column by the property name, not by its id", () => {
		const context = { catalog: {}, titlesMap: new Map() } as unknown as pdfRenderContext;

		const table: any = getTableWithGrouping(data, context, [mockStatus.id]);

		expect(table.table.body[0][0].text).toBe("Статус");
	});
});
