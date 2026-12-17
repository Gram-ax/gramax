import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { act, render, renderHook, screen } from "@testing-library/react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import EditMenu, { useHasItemActions } from "./EditMenu";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
const mockPlatform = { environment: "web" };
const mockPageData = { conf: { isReadOnly: false } };
jest.mock("../../ui-logic/hooks/usePlatform", () => ({ usePlatform: () => mockPlatform }));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		get value() {
			return mockPageData;
		},
	},
}));

jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (select: (state: unknown) => unknown) =>
		select({ data: { behavior: { limitedActions: true, readOnlyTopCategories: true } } }),
}));
jest.mock("@ext/navigation/catalog/SidebarNavigation/store/navigationTreeStore", () => ({
	isReadOnlyGroup: (_state: unknown, id: string) => id === "group",
	useNavigationTreeStore: (select: (state: unknown) => unknown) =>
		select({ catalogBehavior: { limitedActions: true } }),
}));
jest.mock("@ext/item/actions/DeleteArticleTrigger", () => ({ DeleteItemTrigger: () => <div>delete</div> }));
jest.mock("@ext/item/actions/SearchInScopeTrigger", () => ({ SearchInScopeTrigger: () => <div>search-in-scope</div> }));
jest.mock("../enterprise/components/ArticleFavoriteSettingsButton", () => ({
	ArticleFavoriteSettingsButton: () => <div>favorite</div>,
}));

const link = (path: string, type: ItemType): ItemLink =>
	({ ref: { path }, type, pathname: path }) as unknown as ItemLink;

const renderMenu = async (itemLink: ItemLink) => {
	await act(async () => {
		render(
			<DropdownMenu open>
				<DropdownMenuTrigger />
				<DropdownMenuContent>
					<EditMenu itemLink={itemLink} setItemLink={jest.fn()} />
				</DropdownMenuContent>
			</DropdownMenu>,
		);
	});
};

describe("an item of a catalog with limited actions", () => {
	afterEach(() => {
		mockPlatform.environment = "web";
		mockPageData.conf.isReadOnly = false;
	});

	test.each(["web", "tauri"] as const)("opens a menu with only Delete in %s", async (environment) => {
		mockPlatform.environment = environment;
		await renderMenu(link("group/tool", ItemType.article));

		expect(screen.getByText("article.actions.title")).toBeTruthy();
		expect(screen.getByText("delete")).toBeTruthy();
		expect(screen.queryByText("search-in-scope")).toBeNull();
		expect(screen.queryByText("favorite")).toBeNull();
	});

	test("renders nothing for a read-only top-level group", async () => {
		await renderMenu(link("group", ItemType.category));

		expect(screen.queryByText("article.actions.title")).toBeNull();
		expect(screen.queryByText("delete")).toBeNull();
	});

	test("keeps the read-only menu where it cannot be deleted: in a read-only catalog and on DocPortal", async () => {
		mockPageData.conf.isReadOnly = true;
		await renderMenu(link("group/tool", ItemType.article));

		expect(screen.getByText("article.actions.title")).toBeTruthy();
		expect(screen.getByText("search-in-scope")).toBeTruthy();
		expect(screen.getByText("favorite")).toBeTruthy();
		expect(screen.queryByText("delete")).toBeNull();
	});

	test("keeps the read-only menu on DocPortal", async () => {
		mockPlatform.environment = "docportal";
		await renderMenu(link("group/tool", ItemType.article));

		expect(screen.getByText("article.actions.title")).toBeTruthy();
		expect(screen.getByText("search-in-scope")).toBeTruthy();
		expect(screen.queryByText("delete")).toBeNull();
	});
});

describe("the actions trigger of an item", () => {
	const topLevel = [link("group", ItemType.category), link("readme", ItemType.article)];

	test("is hidden for a top-level group of a catalog with limited actions", () => {
		expect(renderHook(() => useHasItemActions(topLevel[0], topLevel)).result.current).toBe(false);
	});

	test("stays for a tool inside a group and for a top-level article", () => {
		expect(renderHook(() => useHasItemActions(link("group/tool", ItemType.article), topLevel)).result.current).toBe(
			true,
		);
		expect(renderHook(() => useHasItemActions(topLevel[1], topLevel)).result.current).toBe(true);
	});
});
