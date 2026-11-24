import CatalogExport from "@ext/catalog/actions/propsEditor/components/CatalogExport";
import { render, screen } from "@testing-library/react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { TooltipProvider } from "@ui-kit/Tooltip";

const renderInMenu = (disabled: boolean) =>
	render(
		<TooltipProvider>
			<DropdownMenu open>
				<DropdownMenuTrigger>Каталог</DropdownMenuTrigger>
				<DropdownMenuContent>
					<CatalogExport disabled={disabled}>{() => <span>PDF</span>}</CatalogExport>
				</DropdownMenuContent>
			</DropdownMenu>
		</TooltipProvider>,
	);

describe("CatalogExport", () => {
	test("unavailable export is a plain item that explains itself, with no sub-menu to open", () => {
		renderInMenu(true);

		const item = screen.getByRole("menuitem");
		expect(item.getAttribute("aria-disabled")).toBe("true");
		expect(item.hasAttribute("aria-haspopup")).toBe(false);

		item.focus();
		expect(document.activeElement).toBe(item);
	});

	test("available export opens its formats as a sub-menu", () => {
		renderInMenu(false);

		expect(screen.getByRole("menuitem").getAttribute("aria-haspopup")).toBe("menu");
	});
});
