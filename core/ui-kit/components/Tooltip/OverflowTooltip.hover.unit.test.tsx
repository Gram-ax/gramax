import { tooltipDelay } from "@core-ui/timings";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TextOverflowTooltip, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@ui-kit/Tooltip";

const CUT_OFF = /Длинное/;

describe("OverflowTooltip under the pointer", () => {
	const hadPointerEvent = "PointerEvent" in window;
	beforeAll(() => {
		if (!hadPointerEvent) window.PointerEvent = class extends MouseEvent {} as typeof PointerEvent;
		jest.useFakeTimers();
	});
	afterAll(() => {
		if (!hadPointerEvent) delete (window as { PointerEvent?: typeof PointerEvent }).PointerEvent;
		jest.useRealTimers();
	});

	beforeEach(() => {
		jest.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(100);
		jest.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(function (this: HTMLElement) {
			return CUT_OFF.test(this.textContent ?? "") ? 300 : 100;
		});
	});
	afterEach(() => jest.restoreAllMocks());

	const label = (name: string) => screen.getAllByText(name)[0];
	const hover = (name: string) => fireEvent.pointerMove(label(name));
	const leave = (name: string) => fireEvent.pointerLeave(label(name));
	const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));
	const shownTooltip = () => screen.queryByRole("tooltip")?.textContent ?? null;

	it("waits the pause again on every next cut-off label the pointer reaches", () => {
		render(
			<TooltipProvider>
				<TextOverflowTooltip disableHoverableContent>Длинное нижнее</TextOverflowTooltip>
				<TextOverflowTooltip disableHoverableContent>Длинное верхнее</TextOverflowTooltip>
			</TooltipProvider>,
		);

		hover("Длинное нижнее");
		wait(tooltipDelay.standard);
		expect(shownTooltip()).toBe("Длинное нижнее");

		leave("Длинное нижнее");
		hover("Длинное верхнее");
		expect(shownTooltip()).not.toBe("Длинное верхнее");

		wait(tooltipDelay.standard);
		expect(shownTooltip()).toBe("Длинное верхнее");
	});

	it("does not take the pause away from the app's tooltips after a label that fits", () => {
		render(
			<TooltipProvider>
				<TextOverflowTooltip>Короткое</TextOverflowTooltip>
				<Tooltip>
					<TooltipTrigger>Действия</TooltipTrigger>
					<TooltipContent>Подсказка</TooltipContent>
				</Tooltip>
			</TooltipProvider>,
		);

		hover("Короткое");
		wait(tooltipDelay.standard);
		expect(shownTooltip()).toBeNull();
		leave("Короткое");
		wait(tooltipDelay.skip);

		hover("Действия");
		expect(shownTooltip()).toBeNull();

		wait(tooltipDelay.standard);
		expect(shownTooltip()).toBe("Подсказка");
	});
});
