import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import ArticleBreadcrumb from "./ArticleBreadcrumb";

const mockPageData = { conf: { isReadOnly: false } };
const mockDeleteOnly = { value: false };
const mockDeleteItem = jest.fn();

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		get value() {
			return mockPageData;
		},
	},
}));
jest.mock("@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider", () => ({
	useArticlePropsStore: (select: (state: unknown) => unknown) =>
		select({ data: { ref: { path: "tools/fragments/tool" }, errorCode: null } }),
}));
jest.mock("@ext/git/core/Diff/components/store/DiffViewModeStore", () => ({ useIsDoublePanel: () => false }));
jest.mock("@ext/git/core/Diff/logic/hooks/useIsDiffView", () => ({ useIsDiffView: () => false }));
jest.mock("@ext/article/LinkCreator/logic/getArticleItemLink", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (links: ItemLink[]) => links[0],
	getArticleItemLinkPath: (links: ItemLink[]) => links.slice(0, 1),
}));
jest.mock("./CollapsibleBreadcrumb", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => null,
}));
jest.mock("@ext/item/EditMenu", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => null,
	useHasItemActions: () => true,
	useIsDeleteOnlyItem: () => mockDeleteOnly.value,
}));
jest.mock("@ext/item/actions/DeleteArticleTrigger", () => ({
	useDeleteItem: () => ({ confirmation: () => null, remove: mockDeleteItem }),
}));
jest.mock("@ext/templates/components/TemplatePicker/ArticleTemplatesDropdown", () => ({
	ArticleTemplatesDropdown: () => <div data-testid="article-templates" />,
}));
jest.mock("@components/Layouts/CatalogLayout/ArticleLayout/ArticleWidthResizer", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => <div data-testid="article-width-resizer" />,
}));

const tool = { ref: { path: "tools/fragments/tool" }, title: "Tool", pathname: "/tools/fragments/tool" } as ItemLink;

const renderHeader = async (hasPreview = false) => {
	await act(async () => {
		render(
			<TooltipProvider>
				<ArticleBreadcrumb hasPreview={hasPreview} itemLinks={[tool]} />
			</TooltipProvider>,
		);
	});
};

describe("the actions of the article in its header", () => {
	afterEach(() => {
		mockDeleteOnly.value = false;
		mockDeleteItem.mockClear();
	});

	test("are a delete button when deleting is all the article allows", async () => {
		mockDeleteOnly.value = true;
		await renderHeader();

		expect(screen.queryByTestId("article-templates")).toBeNull();
		expect(screen.queryByRole("button", { name: "article.actions.title" })).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "delete" }));
		expect(mockDeleteItem).toHaveBeenCalledTimes(1);
	});

	test("stay a menu otherwise", async () => {
		await renderHeader();

		expect(screen.getByRole("button", { name: "article.actions.title" })).toBeTruthy();
		expect(screen.queryByRole("button", { name: "delete" })).toBeNull();
	});

	test("appear once a just-created article reaches the navigation", async () => {
		const { rerender } = render(
			<TooltipProvider>
				<ArticleBreadcrumb hasPreview={false} itemLinks={[]} />
			</TooltipProvider>,
		);
		expect(screen.queryByRole("button", { name: "article.actions.title" })).toBeNull();

		await act(async () => {
			rerender(
				<TooltipProvider>
					<ArticleBreadcrumb hasPreview={false} itemLinks={[tool]} />
				</TooltipProvider>,
			);
		});

		expect(screen.getByRole("button", { name: "article.actions.title" })).toBeTruthy();
	});
});

describe("the article template in its header", () => {
	test("is offered for an editable article", async () => {
		await renderHeader();

		expect(screen.getByTestId("article-templates")).toBeTruthy();
	});
});

describe("the article width in its header", () => {
	afterEach(() => {
		mockPageData.conf.isReadOnly = false;
	});

	test("is offered to readers who cannot edit", async () => {
		mockPageData.conf.isReadOnly = true;
		await renderHeader();

		expect(screen.queryByTestId("article-templates")).toBeNull();
		expect(screen.queryByRole("button", { name: "article.actions.title" })).toBeNull();
		expect(screen.getByTestId("article-width-resizer")).toBeTruthy();
	});

	test("sits next to the article actions", async () => {
		await renderHeader();

		expect(screen.getByRole("button", { name: "article.actions.title" })).toBeTruthy();
		expect(screen.getByTestId("article-width-resizer")).toBeTruthy();
	});

	test("is hidden while the original is previewed beside the article", async () => {
		await renderHeader(true);

		expect(screen.queryByTestId("article-width-resizer")).toBeNull();
	});
});
