import IsMobileService from "@core-ui/ContextServices/isMobileService";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { createElement } from "react";
import { NavigationTreeItemActions } from "./NavigationTreeItemActions";

const mockDeleteOnly = { value: false };
const mockDeleteItem = jest.fn();

jest.mock("@ext/item/EditMenu", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest uses this marker for default-export interop.
	__esModule: true,
	default: () => null,
	useIsDeleteOnlyItem: () => mockDeleteOnly.value,
}));
jest.mock("@ext/item/actions/DeleteArticleTrigger", () => ({
	useDeleteItem: () => ({ confirmation: () => null, remove: mockDeleteItem }),
}));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest uses this marker for default-export interop.
	__esModule: true,
	default: (key: string) => key,
}));

const renderActions = (isMobile: boolean, isCurrentLink = false) =>
	render(
		IsMobileService.Provider({
			value: isMobile,
			children: createElement(
				TooltipProvider,
				null,
				createElement(
					"div",
					{ "data-testid": "row" },
					createElement(NavigationTreeItemActions, {
						itemLink: { isCurrentLink, ref: { path: "article" } } as unknown as ItemLink,
					}),
				),
			),
		}),
	);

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

describe("an item that can only be deleted", () => {
	beforeEach(() => {
		mockDeleteOnly.value = true;
		mockDeleteItem.mockClear();
	});
	afterEach(() => {
		mockDeleteOnly.value = false;
	});

	test("offers a delete button on hover instead of a menu of one item", () => {
		renderActions(false);
		expect(screen.queryByRole("button", { name: "delete" })).toBeNull();

		fireEvent.pointerEnter(screen.getByTestId("row"));
		expect(screen.queryByTestId("article-actions")).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "delete" }));
		expect(mockDeleteItem).toHaveBeenCalledTimes(1);
	});

	test("shows the button to the keyboard as well", () => {
		renderActions(false);
		fireEvent.focusIn(screen.getByTestId("row"));

		expect(screen.getByRole("button", { name: "delete" })).toBeTruthy();
	});
});
