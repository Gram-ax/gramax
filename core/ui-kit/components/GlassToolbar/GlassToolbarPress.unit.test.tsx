import { fireEvent, render, screen } from "@testing-library/react";
import {
	GlassToolbar,
	GlassToolbarButton,
	GlassToolbarToggleButton,
	GlassToolbarToggleGroup,
	GlassToolbarToggleItem,
	GlassToolbarTriggerChevron,
} from "@ui-kit/GlassToolbar";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ReactElement } from "react";

const renderInToolbar = (ui: ReactElement) =>
	render(
		<TooltipProvider>
			<GlassToolbar>{ui}</GlassToolbar>
		</TooltipProvider>,
	);

// `fireEvent` answers `false` for a cancelled event, and the browser moves no focus on a cancelled mousedown.
const pressIsCancelled = () => !fireEvent.mouseDown(screen.getByLabelText("Code block"));

describe("pressing a toolbar button", () => {
	test.each<[string, ReactElement]>([
		["button", <GlassToolbarButton aria-label="Code block" key="button" />],
		["toggle button", <GlassToolbarToggleButton aria-label="Code block" key="toggle" />],
		[
			"toggle item",
			<GlassToolbarToggleGroup key="group" type="multiple">
				<GlassToolbarToggleItem aria-label="Code block" value="code">
					code
				</GlassToolbarToggleItem>
			</GlassToolbarToggleGroup>,
		],
		["trigger chevron", <GlassToolbarTriggerChevron aria-label="Code block" key="chevron" />],
	])("a %s leaves the focus where it was", (_, ui) => {
		renderInToolbar(ui);

		expect(pressIsCancelled()).toBe(true);
	});

	test("a focusable button takes the focus as any button does", () => {
		renderInToolbar(<GlassToolbarButton aria-label="Code block" focusable />);

		expect(pressIsCancelled()).toBe(false);
	});

	test("the caller's own mousedown handler still runs", () => {
		const onMouseDown = jest.fn();
		renderInToolbar(<GlassToolbarToggleButton aria-label="Code block" onMouseDown={onMouseDown} />);

		pressIsCancelled();

		expect(onMouseDown).toHaveBeenCalledTimes(1);
	});
});
