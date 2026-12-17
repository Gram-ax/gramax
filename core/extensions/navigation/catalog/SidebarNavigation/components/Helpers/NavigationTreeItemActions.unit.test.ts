import { toClientCatalogBehavior } from "@core/FileStructue/Catalog/CatalogBehavior";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import IsMobileService from "@core-ui/ContextServices/isMobileService";
import type { CategoryLink, ItemLink } from "@ext/navigation/NavigationLinks";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { createElement } from "react";
import { link, resetNavigationTreeStore, seedTree } from "../../hooks/tests/navigationTreeStoreTestUtils";
import { navigationTreeStore } from "../../store/navigationTreeStore";
import { NavigationTreeItemActions } from "./NavigationTreeItemActions";

const mockMenuItemLinks: ItemLink[] = [];
const mockRemoveItems = jest.fn(async (_items: ItemLink[]) => true);

jest.mock("@ext/item/EditMenu", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest uses this marker for default-export interop.
	__esModule: true,
	default: ({ itemLink }: { itemLink: ItemLink }) => {
		mockMenuItemLinks.push(itemLink);
		return null;
	},
}));
jest.mock("@ext/item/actions/DeleteArticleTrigger", () => ({
	useRemoveItems: () => mockRemoveItems,
}));
// The files check asks the server; the menu is tested without it.
jest.mock("@ext/item/actions/UnreadableFilesNote", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest uses this marker for default-export interop.
	__esModule: true,
	default: () => null,
}));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: unknown) => unknown) => selector({ data: { supportedLanguages: [] } }),
}));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest uses this marker for default-export interop.
	__esModule: true,
	default: (key: string, values?: Record<string, unknown>) => (values ? key + Object.values(values).join("") : key),
}));

const actions = (isMobile: boolean, itemLink: ItemLink, actsOnSelection = false) =>
	IsMobileService.Provider({
		value: isMobile,
		children: createElement(
			TooltipProvider,
			null,
			createElement(
				"div",
				{ "data-testid": "row" },
				createElement(NavigationTreeItemActions, { itemLink, actsOnSelection }),
			),
		),
	});

const renderActions = (isMobile: boolean, isCurrentLink = false) =>
	render(actions(isMobile, { isCurrentLink, ref: { path: "article" } } as unknown as ItemLink));

test.each([false, true])("hides mobile actions after touch and focus (selected: %s)", (isCurrentLink) => {
	renderActions(true, isCurrentLink);
	const row = screen.getByTestId("row");
	fireEvent.pointerEnter(row, { pointerType: "touch" });
	fireEvent.focusIn(row);
	expect(screen.queryByTestId("article-actions")).toBeNull();
});

test("keeps desktop actions available on hover", () => {
	renderActions(false);
	expect(screen.queryByTestId("article-actions")).toBeNull();
	fireEvent.pointerEnter(screen.getByTestId("row"));
	expect(screen.queryByTestId("article-actions")).not.toBeNull();
});

test("shows desktop actions to the keyboard as well", () => {
	renderActions(false);
	fireEvent.focusIn(screen.getByTestId("row"));
	expect(screen.queryByTestId("article-actions")).not.toBeNull();
});

test("hands the open menu the section as the tree has it now, after an article is dragged out", () => {
	const section = (...paths: string[]) =>
		({
			type: "category",
			isCurrentLink: true,
			ref: { path: "platforms" },
			items: paths.map((path) => ({ type: "article", ref: { path } })),
		}) as unknown as CategoryLink;
	const after = section("platforms/youtube");
	const { rerender } = render(actions(false, section("platforms/youtube", "platforms/superjob")));
	fireEvent.keyDown(screen.getByTestId("article-actions"), { key: "Enter" });

	rerender(actions(false, after));

	expect(mockMenuItemLinks.at(-1)).toBe(after);
});

describe("a row of a selection", () => {
	const article = (path: string): ItemLink => ({ ...link(path), type: ItemType.article });
	const section = (path: string, items: ItemLink[]): ItemLink => ({ ...link(path, items), type: ItemType.category });
	const rowOf = (path: string) =>
		({ ...navigationTreeStore.getState().flatIndex[path], isCurrentLink: true }) as ItemLink;
	const openMenu = (path: string, actsOnSelection = true) => {
		render(actions(false, rowOf(path), actsOnSelection));
		fireEvent.keyDown(screen.getByTestId("article-actions"), { key: "Enter" });
	};
	// Every article the deletion removes: "a", "b" and both of its nested articles, as on the confirm button.
	const deleteSelection = "delete 4";

	beforeEach(() => {
		resetNavigationTreeStore();
		seedTree([article("a"), section("b", [article("b/1"), article("b/2")]), article("c"), article("d")]);
		// "b/1" is inside the selected "b": it is deleted with it and counted once.
		navigationTreeStore.setState({ multiSelectedIds: new Set(["b/1", "a", "b"]) });
		mockRemoveItems.mockClear();
		mockMenuItemLinks.length = 0;
	});

	test("has a menu of deleting the whole selection only, counting the nested articles", () => {
		openMenu("a");

		expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["delete4"]);
		expect(mockMenuItemLinks).toHaveLength(0);
	});

	test("deletes the topmost selected rows in one call, in tree order, after the confirmation", async () => {
		openMenu("b");
		fireEvent.click(screen.getByRole("menuitem", { name: deleteSelection }));

		const dialog = await screen.findByRole("alertdialog");
		expect(dialog.textContent).toContain("article.actions.delete.selection.title");
		expect(dialog.textContent).toContain("article.actions.delete.selection.nested");
		expect(mockRemoveItems).not.toHaveBeenCalled();

		// a, b and b's two articles: the selected b/1 is not counted twice.
		fireEvent.click(screen.getByRole("button", { name: "article.actions.delete.buttons.primary 4" }));

		const { flatIndex } = navigationTreeStore.getState();
		await waitFor(() => expect(mockRemoveItems).toHaveBeenCalledWith([flatIndex.a, flatIndex.b]));
		expect(mockRemoveItems).toHaveBeenCalledTimes(1);
		expect(navigationTreeStore.getState().multiSelectedIds.size).toBe(0);
	});

	test("deletes what the confirmation listed, even if the selection changed while it was open", async () => {
		openMenu("a");
		fireEvent.click(screen.getByRole("menuitem", { name: deleteSelection }));
		await screen.findByRole("alertdialog");

		act(() => navigationTreeStore.setState({ multiSelectedIds: new Set(["a", "b", "b/1", "c"]) }));
		fireEvent.click(screen.getByRole("button", { name: "article.actions.delete.buttons.primary 4" }));

		const { flatIndex } = navigationTreeStore.getState();
		await waitFor(() => expect(mockRemoveItems).toHaveBeenCalledWith([flatIndex.a, flatIndex.b]));
	});

	test("keeps everything when the confirmation is cancelled", async () => {
		openMenu("a");
		fireEvent.click(screen.getByRole("menuitem", { name: deleteSelection }));
		await screen.findByRole("alertdialog");

		fireEvent.click(screen.getByRole("button", { name: "article.actions.delete.buttons.secondary" }));

		await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
		expect(mockRemoveItems).not.toHaveBeenCalled();
		expect(navigationTreeStore.getState().multiSelectedIds.size).toBe(3);
	});

	test("keeps its own menu for a row outside the selection", () => {
		openMenu("c");

		expect(mockMenuItemLinks.map((itemLink) => itemLink.ref.path)).toEqual(["c"]);
		expect(screen.queryByRole("menuitem", { name: deleteSelection })).toBeNull();
	});

	test("keeps its own menu outside the tree, as in Favorites", () => {
		openMenu("a", false);

		expect(mockMenuItemLinks.map((itemLink) => itemLink.ref.path)).toEqual(["a"]);
		expect(screen.queryByRole("menuitem", { name: deleteSelection })).toBeNull();
	});

	test("keeps its own menu when only one row is selected", () => {
		navigationTreeStore.setState({ multiSelectedIds: new Set(["a"]) });
		openMenu("a");

		expect(mockMenuItemLinks.map((itemLink) => itemLink.ref.path)).toEqual(["a"]);
	});

	test("says why it can't delete a selection holding a read-only top section", async () => {
		// The reason's tooltip is anchored by the item's ref: a component in between that drops it leaves it unplaced.
		const errors = jest.spyOn(console, "error").mockImplementation(() => undefined);
		act(() =>
			navigationTreeStore.getState().setCatalogBehavior(toClientCatalogBehavior({ readOnlyTopCategories: true })),
		);
		openMenu("a");

		const item = screen.getByRole("menuitem", { name: deleteSelection });
		expect(item.getAttribute("aria-disabled")).toBe("true");
		fireEvent.focus(item);
		expect((await screen.findByRole("tooltip")).textContent).toBe("article.actions.delete.selection.read-only");
		fireEvent.click(item);

		expect(screen.queryByRole("alertdialog")).toBeNull();
		expect(mockRemoveItems).not.toHaveBeenCalled();
		expect(errors.mock.calls.flat().join(" ")).not.toContain("cannot be given refs");
		errors.mockRestore();
	});
});
