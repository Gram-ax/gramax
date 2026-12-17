import { render, screen } from "@testing-library/react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ComponentProps } from "react";
import { ProviderPickerItem } from "./ProviderPickerItem";

const renderItem = (props: Partial<ComponentProps<typeof ProviderPickerItem>> = {}) =>
	render(
		<TooltipProvider>
			<DropdownMenu open>
				<DropdownMenuTrigger>Fragments</DropdownMenuTrigger>
				<DropdownMenuContent>
					<ProviderPickerItem title="Support contacts" {...props}>
						<button aria-label="Actions" type="button" />
					</ProviderPickerItem>
				</DropdownMenuContent>
			</DropdownMenu>
		</TooltipProvider>,
	);

test("keeps the item named by its title while its actions button has a separate name", async () => {
	renderItem();
	const item = await screen.findByRole("menuitem", { name: "Support contacts" });
	expect(item.getAttribute("aria-label")).toBe("Support contacts");
	expect(screen.getByRole("button", { name: "Actions" })).toBeTruthy();
});

test("preserves an explicitly supplied accessible item name", async () => {
	renderItem({ "aria-label": "Choose the support fragment" });
	expect(await screen.findByRole("menuitem", { name: "Choose the support fragment" })).toBeTruthy();
	expect(screen.getByRole("button", { name: "Actions" })).toBeTruthy();
});
