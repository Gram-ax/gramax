import { render, screen } from "@testing-library/react";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "@ui-kit/Dropdown";
import { GlassPanel, glassPanelStyles } from "@ui-kit/GlassPanel";
import { GlassToolbar } from "@ui-kit/GlassToolbar";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/Popover";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import type { ReactNode } from "react";

const withVariant = (variant: "glass" | "inverse" | undefined, children: ReactNode) =>
	variant ? <ComponentVariantProvider variant={variant}>{children}</ComponentVariantProvider> : children;

describe("Glass surface density", () => {
	test("GlassPanel panel material uses 80% opacity with thin blur while window keeps glass-window", () => {
		render(
			<>
				<GlassPanel data-testid="panel" />
				<GlassPanel data-testid="window" material="window" />
			</>,
		);

		const panel = screen.getByTestId("panel");
		expect(panel.className).toContain("bg-alpha-20");
		expect(panel.className).toContain("[--glass-regular:var(--glass-thin)]");
		expect(panel.className).not.toContain("bg-alpha-30");
		expect(panel.className).not.toContain("bg-alpha-40");

		const win = screen.getByTestId("window");
		expect(win.className).toContain("bg-glass-window");
		expect(win.className).not.toContain("bg-alpha-20");
		expect(win.className).not.toContain("[--glass-regular:var(--glass-thin)]");

		const panelClasses = glassPanelStyles();
		expect(panelClasses).toContain("bg-alpha-20");
		expect(panelClasses).toContain("[--glass-regular:var(--glass-thin)]");
	});

	test("GlassToolbar uses 80% opacity with thin glass blur", () => {
		render(<GlassToolbar data-testid="toolbar" />);

		const toolbar = screen.getByTestId("toolbar");
		expect(toolbar.className).toContain("bg-alpha-20");
		expect(toolbar.className).toContain("backdrop-glass-thin");
		expect(toolbar.className).not.toContain("bg-alpha-40");
		expect(toolbar.className).not.toContain("bg-alpha-50");
	});

	test("PopoverContent uses bg-alpha-20 and thin blur in glass variant, keeps default surface outside glass, and respects className overrides", () => {
		const { rerender } = render(
			withVariant(
				"glass",
				<Popover open>
					<PopoverTrigger>open</PopoverTrigger>
					<PopoverContent data-testid="popover">body</PopoverContent>
				</Popover>,
			),
		);

		const glassPopover = screen.getByTestId("popover");
		expect(glassPopover.className).toContain("bg-alpha-20");
		expect(glassPopover.className).toContain("[--glass-regular:var(--glass-thin)]");
		expect(glassPopover.className).not.toContain("bg-alpha-40");

		rerender(
			withVariant(
				"glass",
				<Popover open>
					<PopoverTrigger>open</PopoverTrigger>
					<PopoverContent className="bg-primary-bg" data-testid="popover">
						body
					</PopoverContent>
				</Popover>,
			),
		);

		const overridden = screen.getByTestId("popover");
		expect(overridden.className).toContain("bg-primary-bg");
		expect(overridden.className).not.toContain("bg-alpha-20");

		rerender(
			withVariant(
				undefined,
				<Popover open>
					<PopoverTrigger>open</PopoverTrigger>
					<PopoverContent data-testid="popover">body</PopoverContent>
				</Popover>,
			),
		);

		const defaultPopover = screen.getByTestId("popover");
		expect(defaultPopover.className).toContain("bg-secondary-bg");
		expect(defaultPopover.className).not.toContain("bg-alpha-20");
		expect(defaultPopover.className).not.toContain("[--glass-regular:var(--glass-thin)]");
	});

	test("DropdownMenuContent and DropdownMenuSubContent use bg-alpha-20 and thin blur only in glass variant", () => {
		const { rerender } = render(
			withVariant(
				"glass",
				<DropdownMenu open>
					<DropdownMenuTrigger>open</DropdownMenuTrigger>
					<DropdownMenuContent forceMount>
						<DropdownMenuSub open>
							<DropdownMenuSubTrigger>sub</DropdownMenuSubTrigger>
							<DropdownMenuSubContent forceMount>item</DropdownMenuSubContent>
						</DropdownMenuSub>
					</DropdownMenuContent>
				</DropdownMenu>,
			),
		);

		const glassContent = screen.getByTestId("dropdown-content");
		expect(glassContent.className).toContain("bg-alpha-20");
		expect(glassContent.className).toContain("[--glass-regular:var(--glass-thin)]");
		expect(glassContent.className).not.toContain("bg-alpha-40");

		const glassSub = screen.getByTestId("sub-content");
		expect(glassSub.className).toContain("bg-alpha-20");
		expect(glassSub.className).toContain("[--glass-regular:var(--glass-thin)]");
		expect(glassSub.className).not.toContain("bg-alpha-40");

		rerender(
			withVariant(
				undefined,
				<DropdownMenu open>
					<DropdownMenuTrigger>open</DropdownMenuTrigger>
					<DropdownMenuContent forceMount>
						<DropdownMenuSub open>
							<DropdownMenuSubTrigger>sub</DropdownMenuSubTrigger>
							<DropdownMenuSubContent forceMount>item</DropdownMenuSubContent>
						</DropdownMenuSub>
					</DropdownMenuContent>
				</DropdownMenu>,
			),
		);

		const defaultContent = screen.getByTestId("dropdown-content");
		expect(defaultContent.className).toContain("bg-secondary-bg");
		expect(defaultContent.className).not.toContain("bg-alpha-20");
		expect(defaultContent.className).not.toContain("[--glass-regular:var(--glass-thin)]");

		const defaultSub = screen.getByTestId("sub-content");
		expect(defaultSub.className).toContain("bg-secondary-bg");
		expect(defaultSub.className).not.toContain("bg-alpha-20");
		expect(defaultSub.className).not.toContain("[--glass-regular:var(--glass-thin)]");
	});
});
