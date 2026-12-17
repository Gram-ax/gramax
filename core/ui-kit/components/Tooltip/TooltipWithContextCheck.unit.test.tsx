import { tooltipDelay } from "@core-ui/timings";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { SidebarProvider } from "@ui-kit/Sidebar";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@ui-kit/Tooltip";

describe("Tooltip", () => {
	// jsdom has no PointerEvent, and a tooltip opens on pointermove.
	const hadPointerEvent = "PointerEvent" in window;
	beforeAll(() => {
		if (!hadPointerEvent) window.PointerEvent = class extends MouseEvent {} as typeof PointerEvent;
		jest.useFakeTimers();
	});
	afterAll(() => {
		if (!hadPointerEvent) delete (window as { PointerEvent?: typeof PointerEvent }).PointerEvent;
		jest.useRealTimers();
	});

	// ics-ui-kit's SidebarProvider mounts a TooltipProvider with no delay, and the catalog page lives inside it.
	it("waits the standard hover pause inside a layout that brings its own tooltip provider", () => {
		render(
			<TooltipProvider>
				<SidebarProvider>
					<Tooltip>
						<TooltipTrigger>Действия</TooltipTrigger>
						<TooltipContent>Подсказка</TooltipContent>
					</Tooltip>
				</SidebarProvider>
			</TooltipProvider>,
		);

		fireEvent.pointerMove(screen.getByText("Действия"));
		act(() => jest.advanceTimersByTime(tooltipDelay.standard - 100));
		expect(screen.queryByRole("tooltip")).toBeNull();

		act(() => jest.advanceTimersByTime(100));
		expect(screen.getByRole("tooltip").textContent).toBe("Подсказка");
	});

	// Radix tells the provider a tooltip opened even when a controlled `open` refused, and no close follows.
	it("keeps the pause for every other tooltip after a controlled one refused to open", () => {
		render(
			<TooltipProvider>
				<Tooltip onOpenChange={() => undefined} open={false}>
					<TooltipTrigger>Отказал</TooltipTrigger>
					<TooltipContent>Не показывается</TooltipContent>
				</Tooltip>
				<Tooltip>
					<TooltipTrigger>Действия</TooltipTrigger>
					<TooltipContent>Подсказка</TooltipContent>
				</Tooltip>
			</TooltipProvider>,
		);

		fireEvent.pointerMove(screen.getByText("Отказал"));
		act(() => jest.advanceTimersByTime(tooltipDelay.standard));
		fireEvent.pointerLeave(screen.getByText("Отказал"));
		act(() => jest.advanceTimersByTime(tooltipDelay.skip));

		fireEvent.pointerMove(screen.getByText("Действия"));
		expect(screen.queryByRole("tooltip")).toBeNull();

		act(() => jest.advanceTimersByTime(tooltipDelay.standard));
		expect(screen.getByRole("tooltip").textContent).toBe("Подсказка");
	});

	it("keeps the ui-kit enter and exit animation classes on TooltipContent", () => {
		render(
			<TooltipProvider>
				<Tooltip defaultOpen>
					<TooltipTrigger>Кнопка</TooltipTrigger>
					<TooltipContent data-testid="tooltip-content">Подсказка</TooltipContent>
				</Tooltip>
			</TooltipProvider>,
		);

		const content = screen.getByTestId("tooltip-content");
		expect(content.className).toContain("animate-in");
		expect(content.className).toContain("data-[state=closed]:animate-out");
		expect(content.className).not.toContain("animate-none");
	});
});
