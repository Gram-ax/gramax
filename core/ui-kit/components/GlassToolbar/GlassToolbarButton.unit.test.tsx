import { fireEvent, render, screen } from "@testing-library/react";
import { GlassToolbar, GlassToolbarButton } from "@ui-kit/GlassToolbar";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ReactElement } from "react";

const button = () => screen.getByRole("button", { name: /Синхронизировать/ });

const renderInApp = (ui: ReactElement) =>
	render(
		<TooltipProvider>
			<GlassToolbar>{ui}</GlassToolbar>
		</TooltipProvider>,
	);

describe("GlassToolbarButton", () => {
	test("a blocked button keeps its place in the tab order", () => {
		renderInApp(
			<GlassToolbarButton
				aria-label="Синхронизировать"
				disabled
				disabledReason="Нет сети"
				tooltipText="Синхронизировать"
			/>,
		);

		expect(button().hasAttribute("disabled")).toBe(false);
		expect(button().getAttribute("aria-disabled")).toBe("true");

		button().focus();
		expect(document.activeElement).toBe(button());
	});

	test("the reason is what the tooltip says once the button is focused", async () => {
		renderInApp(
			<GlassToolbarButton
				aria-label="Синхронизировать"
				disabled
				disabledReason="Нет сети"
				tooltipText="Синхронизировать"
			/>,
		);

		fireEvent.keyDown(document.body, { key: "Tab" });
		button().focus();

		// Radix renders the open tooltip twice: the visible bubble and a copy for screen readers.
		expect(await screen.findAllByText("Нет сети")).not.toHaveLength(0);
		expect(screen.getAllByText("Синхронизировать").length).toBeGreaterThan(1);
	});

	test("an available button is rendered untouched", () => {
		renderInApp(<GlassToolbarButton aria-label="Синхронизировать" tooltipText="Синхронизировать" />);

		expect(button().getAttribute("aria-disabled")).toBe(null);
	});
});
