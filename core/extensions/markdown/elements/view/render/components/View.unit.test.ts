import { render } from "@testing-library/react";
import { createElement } from "react";

const status = { id: "status", name: "Статус", type: "Enum", style: "blue", values: ["Done"] };
const mockCatalogProps = { name: "catalog", properties: [status] };
const mockUseViewRenderData = jest.fn();

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = { getViewRenderData: () => "/api/catalog/view/getRenderData" };
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: unknown) => unknown) => selector({ data: mockCatalogProps }),
}));
jest.mock("@ext/properties/components/PropertyService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: { properties: new Map(mockCatalogProps.properties.map((prop) => [prop.id, prop])) } },
}));
jest.mock("@ext/markdown/elements/comment/edit/components/View/BlockCommentView", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: ({ children }: { children: unknown }) => children,
}));
jest.mock("@ext/markdown/elements/view/render/components/Displays/Helpers/Table/Group", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => null,
}));
jest.mock("@ext/markdown/elements/view/render/logic/hooks/useViewRenderData", () => ({
	useViewRenderData: (props: unknown) => mockUseViewRenderData(props),
}));

import View from "@ext/markdown/elements/view/render/components/View";
import { Display } from "@ext/properties/models/display";

// gh#867: a property deleted from the catalog stays in `select`/`groupby` of the views that named it.
const deleted = "a1b2c3d4-deleted-property";

const article = (title: string) => ({
	title,
	resourcePath: `${title}.md`,
	itemPath: `${title}.md`,
	linkPath: title,
	otherProps: [{ ...status, value: ["Done"] }],
});

const headers = (container: HTMLElement) => Array.from(container.querySelectorAll("th")).map((th) => th.textContent);

describe("View with a property deleted from the catalog", () => {
	beforeEach(() => {
		mockUseViewRenderData.mockReset();
		mockUseViewRenderData.mockReturnValue([{ group: null, groupBy: [], articles: [article("first")] }]);
	});

	test("a selected column of a deleted property is not drawn under its raw id", () => {
		const { container } = render(
			createElement(View, {
				defs: [],
				orderby: [],
				groupby: [],
				select: [deleted, "status"],
				display: Display.Table,
			}),
		);

		expect(headers(container)).not.toContain(deleted);
		expect(headers(container)).toContain("Статус");
		expect(mockUseViewRenderData).toHaveBeenLastCalledWith(expect.objectContaining({ select: ["status"] }));
	});

	test("a view grouped by a deleted property is not grouped under its raw id", () => {
		const { container } = render(
			createElement(View, {
				defs: [],
				orderby: [],
				groupby: [deleted],
				select: ["status"],
				display: Display.Table,
			}),
		);

		expect(headers(container)).not.toContain(deleted);
		expect(mockUseViewRenderData).toHaveBeenLastCalledWith(expect.objectContaining({ groupby: [] }));
	});

	test("a view without select and groupby renders", () => {
		// Read mode, print and portal build the tag without `select`/`groupby` when the markdown omits them.
		// No render data yet: the test covers `View` itself, not the display it would draw.
		mockUseViewRenderData.mockReturnValue(null);
		const props = { defs: [], orderby: [], groupby: undefined, select: undefined, display: Display.List };

		expect(() => render(createElement(View, props))).not.toThrow();
		expect(mockUseViewRenderData).toHaveBeenLastCalledWith(
			expect.objectContaining({ groupby: undefined, select: undefined }),
		);
	});
});
