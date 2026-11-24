import ArticleMoveAction from "@ext/article/actions/move/ArticleMoveAction";
import { ContentLanguage } from "@ext/localization/core/model/Language";
import { render, screen } from "@testing-library/react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { TooltipProvider } from "@ui-kit/Tooltip";

let mockCatalogData: { name: string; language?: ContentLanguage; supportedLanguages?: ContentLanguage[] };

jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (s: unknown) => unknown) => selector({ data: mockCatalogData }),
}));

jest.mock("@core/Api/useRouter", () => ({
	useRouter: () => ({ pushPath: jest.fn() }),
}));

jest.mock("@components/Atoms/DismissableToast", () => ({
	useDismissableToast: () => ({ show: jest.fn(), dismiss: { current: null } }),
}));

jest.mock("@core-ui/hooks/useApi", () => ({
	RequestStatus: { Loading: "loading", Idle: "idle" },
	useDeferApi: () => ({ call: jest.fn(), status: "idle" }),
}));

jest.mock("@ext/article/actions/move/SelectWorkspaceAndCatalog", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => null,
}));

const renderInMenu = () =>
	render(
		<TooltipProvider>
			<DropdownMenu open>
				<DropdownMenuTrigger>Статья</DropdownMenuTrigger>
				<DropdownMenuContent>
					<ArticleMoveAction articlePath="catalog/article.md" />
				</DropdownMenuContent>
			</DropdownMenu>
		</TooltipProvider>,
	);

const isMoveDisabled = () => screen.getByRole("menuitem").getAttribute("aria-disabled") === "true";

describe("ArticleMoveAction", () => {
	test("catalog with a main language and no other languages allows moving the article", () => {
		mockCatalogData = { name: "catalog", language: ContentLanguage.ru, supportedLanguages: [ContentLanguage.ru] };
		renderInMenu();

		expect(isMoveDisabled()).toBe(false);
	});

	test("catalog with no language allows moving the article", () => {
		mockCatalogData = { name: "catalog", language: null, supportedLanguages: [] };
		renderInMenu();

		expect(isMoveDisabled()).toBe(false);
	});

	test("catalog with an additional language blocks moving the article", () => {
		mockCatalogData = {
			name: "catalog",
			language: ContentLanguage.ru,
			supportedLanguages: [ContentLanguage.ru, ContentLanguage.en],
		};
		renderInMenu();

		expect(isMoveDisabled()).toBe(true);
	});
});
