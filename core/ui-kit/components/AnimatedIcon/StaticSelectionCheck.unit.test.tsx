import { fireEvent, render, waitFor } from "@testing-library/react";
import { animatedIconLoaders } from "@ui-kit/AnimatedIcon";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSub,
	DropdownMenuSubTrigger,
} from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { Select, SelectContent, SelectItem, SelectItemIndicator, SelectOption } from "@ui-kit/Select";

const isLive = (el: Element | null) => el?.getAttribute("data-animated-icon") === "live";

describe("StaticSelectionCheck in Select and Dropdown", () => {
	afterEach(() => jest.restoreAllMocks());

	test("SelectItem keeps check static on hover while animating other icons", async () => {
		const loadCheck = jest.spyOn(animatedIconLoaders, "check");

		const { baseElement, getByTestId } = render(
			<Select defaultOpen value="a">
				<SelectContent>
					<SelectItem value="a">
						<Icon icon="check" />
						<Icon icon="trash" />
					</SelectItem>
				</SelectContent>
			</Select>,
		);

		fireEvent.pointerEnter(getByTestId("select-item"));

		expect(loadCheck).not.toHaveBeenCalled();
		await waitFor(() => expect(isLive(baseElement.querySelector(".lucide-trash"))).toBe(true));
		for (const el of baseElement.querySelectorAll(".lucide-check")) expect(isLive(el)).toBe(false);
	});

	test("SelectOption and SelectItemIndicator keep indicator icons static on hover", async () => {
		const loadCheck = jest.spyOn(animatedIconLoaders, "check");

		const { baseElement, getByTestId } = render(
			<Select defaultOpen value="a">
				<SelectContent>
					<SelectOption data-testid="select-option" value="a">
						<SelectItemIndicator>
							<Icon icon="check" />
						</SelectItemIndicator>
						<Icon icon="trash" />
					</SelectOption>
				</SelectContent>
			</Select>,
		);

		fireEvent.pointerEnter(getByTestId("select-option"));

		expect(loadCheck).not.toHaveBeenCalled();
		await waitFor(() => expect(isLive(baseElement.querySelector(".lucide-trash"))).toBe(true));
		for (const el of baseElement.querySelectorAll(".lucide-check")) expect(isLive(el)).toBe(false);
	});

	test("Dropdown items keep check static on hover while animating other icons", async () => {
		const loadCheck = jest.spyOn(animatedIconLoaders, "check");

		const { baseElement, getAllByTestId } = render(
			<DropdownMenu open>
				<DropdownMenuContent>
					<DropdownMenuItem>
						<Icon icon="check" />
						<Icon icon="trash" />
					</DropdownMenuItem>
					<DropdownMenuCheckboxItem checked>
						<Icon icon="check" />
					</DropdownMenuCheckboxItem>
					<DropdownMenuRadioGroup value="a">
						<DropdownMenuRadioItem value="a">
							<Icon icon="check" />
						</DropdownMenuRadioItem>
					</DropdownMenuRadioGroup>
					<DropdownMenuSub>
						<DropdownMenuSubTrigger>
							<Icon icon="check" />
						</DropdownMenuSubTrigger>
					</DropdownMenuSub>
				</DropdownMenuContent>
			</DropdownMenu>,
		);

		for (const item of getAllByTestId("dropdown-item")) fireEvent.pointerEnter(item);

		expect(loadCheck).not.toHaveBeenCalled();
		await waitFor(() => expect(isLive(baseElement.querySelector(".lucide-trash"))).toBe(true));
		const checks = baseElement.querySelectorAll(".lucide-check");
		expect(checks.length).toBeGreaterThanOrEqual(4);
		for (const el of checks) expect(isLive(el)).toBe(false);
	});
});
