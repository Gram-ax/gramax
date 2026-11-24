import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ConfirmOptions } from "@ui-kit/ConfirmPopover";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { DeleteItemButton } from "./DeleteItemButton";

const mockRemove = jest.fn();
const mockConfirmation: { value: ConfirmOptions | null } = { value: null };

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("./DeleteArticleTrigger", () => ({
	useDeleteItem: () => ({ confirmation: () => mockConfirmation.value, remove: mockRemove }),
}));

const tool = { ref: { path: "tools/fragments/tool" }, title: "Tool", pathname: "/tools/fragments/tool" } as ItemLink;

const renderButton = async () => {
	await act(async () => {
		render(
			<TooltipProvider>
				<DeleteItemButton itemLink={tool}>
					<button type="button" />
				</DeleteItemButton>
			</TooltipProvider>,
		);
	});
};

describe("DeleteItemButton", () => {
	afterEach(() => {
		mockConfirmation.value = null;
		mockRemove.mockClear();
	});

	test("asks in a popover before deleting", async () => {
		mockConfirmation.value = { title: "Delete article?", confirmText: "Delete" };
		await renderButton();

		fireEvent.click(screen.getByRole("button", { name: "delete" }));
		await screen.findByRole("alertdialog", { name: "Delete article?" });
		expect(mockRemove).not.toHaveBeenCalled();

		fireEvent.click(screen.getByRole("button", { name: "Delete" }));
		expect(mockRemove).toHaveBeenCalledTimes(1);
	});

	test("deletes at once when there is nothing to ask", async () => {
		await renderButton();

		fireEvent.click(screen.getByRole("button", { name: "delete" }));

		expect(screen.queryByRole("alertdialog")).toBeNull();
		expect(mockRemove).toHaveBeenCalledTimes(1);
	});
});
