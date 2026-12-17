// biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers
import { toClientCatalogBehavior } from "@core/FileStructue/Catalog/CatalogBehavior";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import { PlatformServiceNew } from "@core-ui/PlatformService";
import { openNotificationSettings } from "@ext/enterprise/notifications/subscriptions/openNotificationSettings";
import {
	link,
	resetNavigationTreeStore,
	seedTree,
} from "@ext/navigation/catalog/SidebarNavigation/hooks/tests/navigationTreeStoreTestUtils";
import { navigationTreeStore } from "@ext/navigation/catalog/SidebarNavigation/store/navigationTreeStore";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { Environment } from "../../../app/resolveModule/env";
import EditMenu from "./EditMenu";

jest.mock("@ext/localization/locale/translate", () => ({ __esModule: true, default: (key: string) => key }));
jest.mock("../../ui-logic/hooks/usePlatform", () => ({
	usePlatform: () => {
		const environment = mockEnvironment ?? (mockIsTauri ? "tauri" : "web");
		return { environment, isTauri: environment === "tauri", isWeb: environment === "web" };
	},
}));
let mockEnvironment: Environment | undefined;
let mockIsTauri = false;
let mockShowActions = false;
let mockArticleErrorCode: number | null = null;
const mockConf = { isReadOnly: false, enterpriseCloud: { url: "", enabled: false } };
let mockWorkspaceGesUrl: string | undefined;
let mockCatalogName: string;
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
		selector({ data: { name: mockCatalogName, sourceName: mockSourceName, behavior: {} } }),
}));
jest.mock("@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider", () => ({
	useArticlePropsStore: (selector: (store: unknown) => unknown) =>
		selector({ data: { ref: { path: "readme" }, errorCode: mockArticleErrorCode } }),
}));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	__esModule: true,
	default: { current: () => ({ enterprise: { gesUrl: mockWorkspaceGesUrl } }) },
}));
jest.mock("@ext/enterprise/notifications/subscriptions/useNotificationPermissions", () => ({
	useNotificationPermissions: () => ({
		canManagePersonalSubscription: true,
		canManageSubscribers: false,
		canBroadcast: false,
	}),
}));
jest.mock("@ui-kit/Dropdown", () => ({
	DropdownMenuItem: ({ onSelect, children }: { onSelect: () => void; children: ReactNode }) => (
		<button onClick={onSelect} type="button">
			{children}
		</button>
	),
	DropdownMenuLabel: () => null,
	DropdownMenuSeparator: () => <hr />,
}));
jest.mock("@ext/enterprise/notifications/subscriptions/openNotificationSettings", () => ({
	openNotificationSettings: jest.fn(),
}));
jest.mock("../article/actions/move/ArticleMoveAction", () => ({ __esModule: true, default: () => "[move]" }));
jest.mock("@ext/item/actions/CopyArticleLinkTrigger", () => ({
	CopyArticleLinkTrigger: ({ pathname }: { pathname: string }) => `[copy-link:${pathname}]`,
}));
jest.mock("@ext/item/actions/DeleteArticleTrigger", () => ({ DeleteItemTrigger: () => "[delete]" }));
jest.mock("@ext/bugsnag/components/BugsnagTrigger", () => ({
	__esModule: true,
	default: () => (mockShowActions ? "[report]" : null),
}));
jest.mock("@ext/git/actions/Revisions/components/ArticleRevisionTrigger", () => ({
	ArticleRevisionTrigger: () => (mockShowActions ? "[history]" : null),
}));
jest.mock("@ext/item/actions/SearchInScopeTrigger", () => ({
	SearchInScopeTrigger: () => (mockShowActions ? "[search]" : null),
}));
jest.mock("../../components/Actions/ShowInExplorer", () => ({
	__esModule: true,
	default: () => (mockShowActions && mockIsTauri ? "[explorer]" : null),
}));
jest.mock("../enterprise/components/ArticleFavoriteSettingsButton", () => ({
	ArticleFavoriteSettingsButton: () => null,
}));
jest.mock("../enterprise/components/EnterpriseCheckStyleGuide", () => ({ __esModule: true, default: () => null }));
jest.mock("../properties/components/Helpers/ArticleLinks", () => ({
	__esModule: true,
	default: () => (mockShowActions ? "[links]" : null),
}));
const mockSettingsTrigger = jest.fn<ReactNode, [object]>(() => null);
jest.mock("./actions/propsEditor/components/PropsEditorTrigger", () => ({
	__esModule: true,
	default: (props: object) => mockSettingsTrigger(props),
}));

const article = (path: string): ItemLink => ({ ...link(path), pathname: path, type: ItemType.article });
const group = (path: string, items: ItemLink[]): ItemLink => ({
	...link(path, items),
	pathname: path,
	type: ItemType.category,
});

const menuOf = (itemLink: ItemLink) =>
	render(<EditMenu itemLink={itemLink} setItemLink={() => undefined} />).container.textContent;

beforeEach(() => {
	mockSettingsTrigger.mockClear();
	mockCatalogName = "catalog";
	mockConf.isReadOnly = false;
	mockWorkspaceGesUrl = undefined;
	mockEnvironment = undefined;
	mockIsTauri = false;
	mockShowActions = false;
	mockArticleErrorCode = null;
	mockConf.enterpriseCloud = { url: "", enabled: false };
	mockSourceName = "https://git.example/repo.git";
	resetNavigationTreeStore();
	seedTree([group("fragments", [article("fragments/a")]), article("readme")]);
});

describe("The edit menu of an article", () => {
	test.each([article("readme"), group("fragments", [article("fragments/a")])])(
		"opens subscription settings for $title from the first action",
		(item) => {
			mockWorkspaceGesUrl = "https://ges.example";
			const web = jest.spyOn(PlatformServiceNew, "isWeb", "get").mockReturnValue(true);
			try {
				const text = menuOf(item);
				const label = "notifications.subscriptions.menu-item";
				expect(text.startsWith(label)).toBe(true);
				fireEvent.click(screen.getByRole("button", { name: label }));
				expect(openNotificationSettings).toHaveBeenLastCalledWith(
					item.ref.path,
					undefined,
					expect.objectContaining({ setItemLink: expect.any(Function) }),
				);
			} finally {
				web.mockRestore();
			}
		},
	);

	test.each([article("readme"), group("fragments", [article("fragments/a")])])(
		"uses one settings action for $title",
		(item) => {
			mockWorkspaceGesUrl = "https://ges.example";
			const web = jest.spyOn(PlatformServiceNew, "isWeb", "get").mockReturnValue(true);
			try {
				menuOf(item);
				expect(mockSettingsTrigger.mock.calls).toEqual([[expect.objectContaining({ itemLink: item })]]);
				expect(mockSettingsTrigger.mock.calls[0][0]).not.toHaveProperty("notificationsOnly");
				mockSettingsTrigger.mockClear();
				mockConf.isReadOnly = true;
				menuOf(item);
				expect(mockSettingsTrigger.mock.calls).toEqual([[expect.objectContaining({ itemLink: item })]]);
				expect(mockSettingsTrigger.mock.calls[0][0]).not.toHaveProperty("notificationsOnly");
				mockSettingsTrigger.mockClear();
				mockCatalogName = "catalog:commit-b9c131";
				menuOf(item);
				expect(mockSettingsTrigger).not.toHaveBeenCalled();
				mockCatalogName = "catalog";
				web.mockReturnValue(false);
				menuOf(item);
				expect(mockSettingsTrigger).not.toHaveBeenCalled();
			} finally {
				web.mockRestore();
			}
		},
	);
	test("hides the actions of a broken article", () => {
		act(() => navigationTreeStore.getState().setCatalogBehavior(toClientCatalogBehavior({})));

		expect(menuOf({ ...article("readme"), options: { isHasErrorCode: true } })).toBe("[move][delete]");
	});

	test("offers no move for a top-level article that nesting would turn into a locked group", () => {
		act(() =>
			navigationTreeStore.getState().setCatalogBehavior(toClientCatalogBehavior({ readOnlyTopCategories: true })),
		);

		expect(menuOf(article("readme"))).toBe("[copy-link:readme][delete]");
		expect(menuOf(article("fragments/a"))).toBe("[move][copy-link:fragments/a][delete]");
	});

	test("offers no move or deletion for a read-only group", () => {
		act(() =>
			navigationTreeStore.getState().setCatalogBehavior(toClientCatalogBehavior({ readOnlyTopCategories: true })),
		);

		expect(menuOf(group("fragments", [article("fragments/a")]))).toBe("[copy-link:fragments]");
	});

	test("offers move and deletion without the flag", () => {
		act(() => navigationTreeStore.getState().setCatalogBehavior(toClientCatalogBehavior({})));

		expect(menuOf(article("readme"))).toBe("[move][copy-link:readme][delete]");
	});
});

describe("Copying an article link from its menu", () => {
	beforeEach(() => act(() => navigationTreeStore.getState().setCatalogBehavior(toClientCatalogBehavior({}))));

	test("offers no link copying in an unpublished catalog, which has nothing to link to", () => {
		mockSourceName = undefined;
		expect(menuOf(article("readme"))).toBe("[move][delete]");
	});

	test("does not add link copying to a read-only catalog", () => {
		mockConf.isReadOnly = true;
		try {
			expect(menuOf(article("readme"))).toBe("");
		} finally {
			mockConf.isReadOnly = false;
		}
	});
});

describe("Article menu separators", () => {
	const menuWithSeparators = (itemLink: ItemLink) => {
		mockShowActions = true;
		const { container } = render(<EditMenu itemLink={itemLink} setItemLink={() => undefined} />);
		return container.innerHTML.replace(/<hr\s*\/?>(?:<\/hr>)?/g, "|");
	};
	const brokenArticle = (): ItemLink => ({ ...article("readme"), options: { isHasErrorCode: true } });

	test.each([false, true])("has no empty groups for a broken article, GES=%s", (ges) => {
		mockWorkspaceGesUrl = ges ? "https://ges.example" : undefined;
		expect(menuWithSeparators(brokenArticle())).toBe("[move]|[report]|[delete]");
	});

	test.each([false, true])("has no leading separator when moving is restricted, GES=%s", (ges) => {
		mockWorkspaceGesUrl = ges ? "https://ges.example" : undefined;
		act(() =>
			navigationTreeStore.getState().setCatalogBehavior(toClientCatalogBehavior({ readOnlyTopCategories: true })),
		);
		expect(menuWithSeparators(brokenArticle())).toBe("[report]|[delete]");
	});

	test("has no leading or trailing separator for a broken read-only group", () => {
		act(() =>
			navigationTreeStore.getState().setCatalogBehavior(toClientCatalogBehavior({ readOnlyTopCategories: true })),
		);
		const item = { ...group("fragments", [article("fragments/a")]), options: { isHasErrorCode: true } };
		expect(menuWithSeparators(item)).toBe("[report]");
	});

	test("keeps the explorer group for a broken desktop article", () => {
		mockIsTauri = true;
		expect(menuWithSeparators(brokenArticle())).toBe("[move][explorer]|[report]|[delete]");
	});

	test.each([false, true])("keeps non-empty action groups for articles without a navigation error, GES=%s", (ges) => {
		mockWorkspaceGesUrl = ges ? "https://ges.example" : undefined;
		expect(menuWithSeparators(article("readme"))).toBe(
			"[move][search]|[copy-link:readme]|[history]|[report]|[delete]",
		);
	});

	test("has no double separator in an unpublished catalog without link copying", () => {
		mockSourceName = undefined;
		expect(menuWithSeparators(article("readme"))).toBe("[move][search]|[history]|[report]|[delete]");
	});

	test.each([false, true])("keeps groups when only the article body failed to parse, GES=%s", (ges) => {
		mockWorkspaceGesUrl = ges ? "https://ges.example" : undefined;
		mockArticleErrorCode = 500;
		expect(menuWithSeparators(article("readme"))).toBe(
			"[move][search]|[copy-link:readme]|[history]|[report]|[delete]",
		);
	});

	test("does not render a broken article menu in a read-only catalog", () => {
		mockConf.isReadOnly = true;
		expect(menuWithSeparators(brokenArticle())).toBe("");
	});

	test.each(["docportal", "static", "cli"] as const)(
		"has no leading or trailing separator in %s read-only menu",
		(environment) => {
			mockEnvironment = environment;
			expect(menuWithSeparators(article("readme"))).toBe("[search]");
		},
	);

	test("has no leading or trailing separator in a read-only web catalog without notifications", () => {
		mockConf.isReadOnly = true;
		expect(menuWithSeparators(article("readme"))).toBe("[search]");
	});

	test("separates notification actions from search without a trailing separator in a read-only GES catalog", () => {
		mockConf.isReadOnly = true;
		mockWorkspaceGesUrl = "https://ges.example";
		mockSettingsTrigger.mockReturnValueOnce("[settings]");
		const web = jest.spyOn(PlatformServiceNew, "isWeb", "get").mockReturnValue(true);
		try {
			const html = menuWithSeparators(article("readme"));
			expect(html.startsWith("|")).toBe(false);
			expect(html).toMatch(/notifications\.subscriptions\.menu-item<\/button>\[settings\]\|\[search\]$/);
		} finally {
			web.mockRestore();
		}
	});
});
