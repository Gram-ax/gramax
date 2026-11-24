import { CatalogViewItem } from "@ext/catalog/views/components/Helpers/CatalogViews";
import type { CatalogView } from "@ext/catalog/views/models/CatalogViews";
import { fireEvent, render, screen } from "@testing-library/react";
import { DisabledReason, TooltipProvider } from "@ui-kit/Tooltip";

const view = { id: "drafts", name: "Черновики" } as CatalogView;

describe("CatalogViewItem", () => {
	test("a view blocked by another edit anchors the reason and does not open on click", () => {
		const errors = jest.spyOn(console, "error").mockImplementation(() => {});
		const onItemClick = jest.fn();

		render(
			<TooltipProvider>
				<DisabledReason reason="Сначала сохраните или отмените изменения текущего представления">
					<CatalogViewItem editable={false} onItemClick={onItemClick} view={view} />
				</DisabledReason>
			</TooltipProvider>,
		);

		const row = screen.getByTestId("catalog-view-item");
		expect(row.getAttribute("aria-disabled")).toBe("true");
		fireEvent.click(row);
		expect(onItemClick).not.toHaveBeenCalled();
		expect(errors.mock.calls.filter(([message]) => String(message).includes("cannot be given refs"))).toHaveLength(
			0,
		);

		errors.mockRestore();
	});
});
