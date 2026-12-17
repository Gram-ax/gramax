import { render, screen } from "@testing-library/react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import type { ComponentProps } from "react";

const renderLabel = ({
	variant,
	surface,
}: {
	variant?: ComponentProps<typeof DropdownMenuLabel>["variant"];
	surface?: ComponentProps<typeof ComponentVariantProvider>["variant"];
} = {}) =>
	render(
		<ComponentVariantProvider variant={surface}>
			<DropdownMenu open>
				<DropdownMenuTrigger />
				<DropdownMenuContent>
					<DropdownMenuLabel data-testid="label" variant={variant}>
						Heading
					</DropdownMenuLabel>
				</DropdownMenuContent>
			</DropdownMenu>
		</ComponentVariantProvider>,
	);

describe("DropdownMenuLabel", () => {
	test("keeps default menu-title styling when variant is omitted", () => {
		renderLabel();

		const label = screen.getByTestId("label");
		expect(label.className).toContain("text-sm");
		expect(label.className).toContain("font-semibold");
		expect(label.className).toContain("text-primary-fg");
	});

	test("uses muted small light-weight group heading styling for variant='group' on default and glass surfaces", () => {
		renderLabel({ variant: "group", surface: "glass" });

		const label = screen.getByTestId("label");
		expect(label.className).toContain("text-xs");
		expect(label.className).toContain("font-light");
		expect(label.className).toContain("text-muted");
		expect(label.className).toContain("px-2");
		expect(label.className).toContain("py-1.5");
		expect(label.className).not.toContain("text-sm");
		expect(label.className).not.toContain("font-semibold");
		expect(label.className).not.toContain("text-primary-fg");
	});

	test("uses inverse muted color for variant='group' on inverse surfaces", () => {
		renderLabel({ variant: "group", surface: "inverse" });

		const label = screen.getByTestId("label");
		expect(label.className).toContain("text-xs");
		expect(label.className).toContain("font-light");
		expect(label.className).toContain("text-inverse-muted");
		expect(label.className).not.toContain("text-inverse-primary-fg");
	});
});
