import { fireEvent, render } from "@testing-library/react";
import { createElement } from "react";
import { ArticleRevisionTrigger } from "./ArticleRevisionTrigger";

const mockSetFilter = jest.fn();

jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: unknown) => unknown) =>
		selector({ data: { basePath: ".workspace/tools" } }),
}));
jest.mock("@ext/git/actions/Revisions/logic/store/RevisionCatalogStore", () => ({
	useRevisionCatalogStore: (selector: (state: unknown) => unknown) =>
		selector({ filter: null, setFilter: mockSetFilter }),
}));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@components/Atoms/Icon", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => null,
}));
jest.mock("@ui-kit/FloatingPanel", () => ({ usePanelToggle: () => ({ open: jest.fn() }) }));
jest.mock("@ui-kit/Dropdown", () => ({
	DropdownMenuItem: ({ onSelect, children }: { onSelect: () => void; children: unknown }) =>
		require("react").createElement("button", { onClick: onSelect, type: "button" }, children),
}));

const renderFor = (path: string) =>
	render(
		createElement(ArticleRevisionTrigger, {
			itemLink: { ref: { path }, title: "A", pathname: "/a" } as never,
		}),
	);

describe("ArticleRevisionTrigger", () => {
	beforeEach(() => mockSetFilter.mockReset());

	test("filters the history by the article's path in its catalog's repository", () => {
		const { getByRole } = renderFor(".workspace/tools/fragments/a.md");

		fireEvent.click(getByRole("button"));

		expect(mockSetFilter).toHaveBeenCalledWith({
			articles: [{ path: "fragments/a.md", name: "A", pathname: "/a" }],
		});
	});

	test("offers no history for an item outside the catalog's folder", () => {
		const { container } = renderFor("other/a.md");

		expect(container.innerHTML).toBe("");
	});
});
