import { CatalogViewItem } from "@ext/catalog/views/components/Helpers/CatalogViews";
import type { CatalogView } from "@ext/catalog/views/models/CatalogViews";
import { render, screen } from "@testing-library/react";
import { DisabledReason, TooltipProvider } from "@ui-kit/Tooltip";

const view = { id: "drafts", name: "Черновики" } as CatalogView;

describe("CatalogViewItem", () => {
	test("a view blocked by another edit keeps its row layout and anchors the reason", () => {
		const errors = jest.spyOn(console, "error").mockImplementation(() => {});

		render(
			<TooltipProvider>
				<DisabledReason reason="Сначала сохраните или отмените изменения текущего представления">
					<CatalogViewItem editable={false} onItemClick={() => {}} view={view} />
				</DisabledReason>
			</TooltipProvider>,
		);

		const row = screen.getByTestId("catalog-view-item");
		const classes = row.className.split(" ");
		expect(row.getAttribute("aria-disabled")).toBe("true");
		expect(classes).toContain("py-1");
		expect(classes).toContain("aria-selected:bg-secondary-border");
		expect(classes).toContain("aria-disabled:opacity-50");
		expect(errors.mock.calls.filter(([message]) => String(message).includes("cannot be given refs"))).toHaveLength(
			0,
		);

		errors.mockRestore();
	});
});
