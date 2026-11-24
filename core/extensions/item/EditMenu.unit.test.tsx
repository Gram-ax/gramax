// biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers
import { toClientCatalogBehavior } from "@core/FileStructue/Catalog/CatalogBehavior";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import {
	link,
	resetNavigationTreeStore,
	seedTree,
} from "@ext/navigation/catalog/SidebarNavigation/hooks/tests/navigationTreeStoreTestUtils";
import { navigationTreeStore } from "@ext/navigation/catalog/SidebarNavigation/store/navigationTreeStore";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { act, render } from "@testing-library/react";
import EditMenu from "./EditMenu";

jest.mock("@ext/localization/locale/translate", () => ({ __esModule: true, default: (key: string) => key }));
jest.mock("../../ui-logic/hooks/usePlatform", () => ({ usePlatform: () => ({ environment: "web" }) }));
const mockConf = { isReadOnly: false, enterpriseCloud: { url: "", enabled: false } };
let mockWorkspaceGesUrl: string | undefined;
let mockSourceName: string | undefined;

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	__esModule: true,
	default: {
		get value() {
			return { conf: mockConf };
		},
	},
}));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (store: unknown) => unknown) =>
		selector({ data: { sourceName: mockSourceName, behavior: {} } }),
}));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	__esModule: true,
	default: { current: () => ({ enterprise: { gesUrl: mockWorkspaceGesUrl } }) },
}));
jest.mock("@ext/enterprise/utils/useIsEnterprise", () => ({ useIsEnterprise: () => false }));
jest.mock("@ui-kit/Dropdown", () => ({
	DropdownMenuLabel: () => null,
	DropdownMenuSeparator: () => null,
}));
jest.mock("../article/actions/move/ArticleMoveAction", () => ({ __esModule: true, default: () => "[move]" }));
jest.mock("@ext/item/actions/DeleteArticleTrigger", () => ({ DeleteItemTrigger: () => "[delete]" }));
jest.mock("@ext/bugsnag/components/BugsnagTrigger", () => ({ __esModule: true, default: () => null }));
jest.mock("@ext/enterprise/components/NotificationSettingsButton", () => ({ NotificationSettingsButton: () => null }));
jest.mock("@ext/git/actions/Revisions/components/ArticleRevisionTrigger", () => ({
	ArticleRevisionTrigger: () => null,
}));
jest.mock("@ext/item/actions/SearchInScopeTrigger", () => ({ SearchInScopeTrigger: () => null }));
jest.mock("../../components/Actions/ExportToDocxOrPdf", () => ({ __esModule: true, default: () => null }));
jest.mock("../../components/Actions/ShowInExplorer", () => ({ __esModule: true, default: () => null }));
jest.mock("../catalog/actions/share/components/ShareAction", () => ({
	__esModule: true,
	default: ({ copyOnly }: { copyOnly?: boolean }) => (copyOnly ? "[share:copy]" : "[share:modal]"),
}));
jest.mock("../enterprise/components/ArticleFavoriteSettingsButton", () => ({
	ArticleFavoriteSettingsButton: () => null,
}));
jest.mock("../enterprise/components/EnterpriseCheckStyleGuide", () => ({ __esModule: true, default: () => null }));
jest.mock("../properties/components/Helpers/ArticleLinks", () => ({ __esModule: true, default: () => null }));
jest.mock("../templates/components/TemplateItemList", () => ({ __esModule: true, default: () => null }));
jest.mock("./actions/propsEditor/components/PropsEditorTrigger", () => ({ __esModule: true, default: () => null }));

const article = (path: string): ItemLink => ({ ...link(path), type: ItemType.article });
const group = (path: string, items: ItemLink[]): ItemLink => ({ ...link(path, items), type: ItemType.category });

const menuOf = (itemLink: ItemLink) =>
	render(<EditMenu itemLink={itemLink} setItemLink={() => undefined} />).container.textContent;

beforeEach(() => {
	mockConf.enterpriseCloud = { url: "", enabled: false };
	mockWorkspaceGesUrl = undefined;
	mockSourceName = "https://git.example/repo.git";
	resetNavigationTreeStore();
	seedTree([group("fragments", [article("fragments/a")]), article("readme")]);
});

describe("The edit menu of an article", () => {
	test("hides the actions of a broken article", () => {
		act(() => navigationTreeStore.getState().setCatalogBehavior(toClientCatalogBehavior({})));

		expect(menuOf({ ...article("readme"), options: { isHasErrorCode: true } })).toBe("[move][delete]");
	});

	test("offers no move for a top-level article that nesting would turn into a locked group", () => {
		act(() =>
			navigationTreeStore.getState().setCatalogBehavior(toClientCatalogBehavior({ readOnlyTopCategories: true })),
		);

		expect(menuOf(article("readme"))).toBe("[share:modal][delete]");
		expect(menuOf(article("fragments/a"))).toBe("[move][share:modal][delete]");
	});

	test("offers no move or deletion for a read-only group", () => {
		act(() =>
			navigationTreeStore.getState().setCatalogBehavior(toClientCatalogBehavior({ readOnlyTopCategories: true })),
		);

		expect(menuOf(group("fragments", [article("fragments/a")]))).toBe("[share:modal]");
	});

	test("offers move and deletion without the flag", () => {
		act(() => navigationTreeStore.getState().setCatalogBehavior(toClientCatalogBehavior({})));

		expect(menuOf(article("readme"))).toBe("[move][share:modal][delete]");
	});
});

describe("Sharing an article", () => {
	const shareOf = (itemLink: ItemLink) => {
		act(() => navigationTreeStore.getState().setCatalogBehavior(toClientCatalogBehavior({})));
		return menuOf(itemLink).match(/\[share:\w+\]/)?.[0];
	};

	test("opens the token warning outside GES", () => {
		expect(shareOf(article("readme"))).toBe("[share:modal]");
	});

	test("copies the link without the warning in GES", () => {
		mockWorkspaceGesUrl = "https://ges.example";

		expect(shareOf(article("readme"))).toBe("[share:copy]");
	});

	test("copies the link without the warning in GES Cloud", () => {
		mockConf.enterpriseCloud = { url: "https://cloud.example", enabled: true };

		expect(shareOf(article("readme"))).toBe("[share:copy]");
	});

	test("is hidden while the catalog is unpublished", () => {
		mockSourceName = undefined;

		expect(shareOf(article("readme"))).toBeUndefined();
	});
});
