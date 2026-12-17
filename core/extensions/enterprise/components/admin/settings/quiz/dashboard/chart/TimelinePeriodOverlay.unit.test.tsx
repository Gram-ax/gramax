import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ComponentProps } from "react";
import { QuizPlot } from "./QuizPlot";
import { TimelinePeriodOverlay } from "./TimelinePeriodOverlay";
import { useTimelinePlot } from "./useTimelinePlot";

function Timeline({
	stacked = false,
	...props
}: Omit<ComponentProps<typeof TimelinePeriodOverlay>, "layout" | "stacked"> & { stacked?: boolean }) {
	const plot = useTimelinePlot(props.days, props.series, stacked);
	return (
		<QuizPlot {...plot}>
			{(layout) => <TimelinePeriodOverlay {...props} layout={layout} stacked={stacked} />}
		</QuizPlot>
	);
}

const days = (n: number) =>
	Array.from({ length: n }, (_, i) => new Date(Date.UTC(2026, 8, i + 10)).toISOString().slice(0, 10));
const series = (n: number) => [
	{ key: "a", name: "A", color: "#60A5FA", values: Array.from({ length: n }, (_, i) => i) },
];

class FakeResizeObserver {
	private readonly _callback: ResizeObserverCallback;
	constructor(callback: ResizeObserverCallback) {
		this._callback = callback;
	}
	observe() {
		this._callback([{ contentRect: { width: 600 } } as ResizeObserverEntry], this as unknown as ResizeObserver);
	}
	unobserve() {}
	disconnect() {}
}

beforeAll(() => {
	if (!window.PointerEvent) window.PointerEvent = class extends MouseEvent {} as unknown as typeof PointerEvent;
	global.ResizeObserver = FakeResizeObserver;
	SVGElement.prototype.setPointerCapture = jest.fn();
	Object.defineProperty(SVGElement.prototype, "getBBox", {
		configurable: true,
		value: () => ({ x: 0, y: 0, width: 0, height: 0 }),
	});
});

afterAll(() => {
	Reflect.deleteProperty(SVGElement.prototype, "getBBox");
});

const frame = () => act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));

describe("TimelinePeriodOverlay", () => {
	it("does not throw when the series shrinks under a hovered or brushed day", async () => {
		const onRange = jest.fn();
		const view = render(
			<TooltipProvider>
				<Timeline days={days(5)} label="chart" markers={[]} onRange={onRange} series={series(5)} />
			</TooltipProvider>,
		);
		await frame();
		const svg = await screen.findByRole("application");
		fireEvent.pointerDown(svg, { clientX: 1000, pointerId: 1 });
		fireEvent.pointerMove(svg, { clientX: 1000, pointerId: 1 });
		await frame();
		fireEvent.pointerUp(svg, { clientX: 1000, pointerId: 1 });
		expect(onRange).toHaveBeenCalledWith(4, 4);

		expect(() =>
			view.rerender(
				<TooltipProvider>
					<Timeline days={days(2)} label="chart" markers={[]} onRange={onRange} series={series(2)} />
				</TooltipProvider>,
			),
		).not.toThrow();
		await frame();
		expect(screen.getByRole("application")).toBeTruthy();
	});

	it("includes days beyond the renderer's default category limit in a stacked chart", async () => {
		const onRange = jest.fn();
		render(<Timeline days={days(120)} label="chart" markers={[]} onRange={onRange} series={series(120)} stacked />);
		const chart = await screen.findByRole("application");
		fireEvent.pointerDown(chart, { clientX: 600, pointerId: 1 });
		fireEvent.pointerUp(chart, { clientX: 600, pointerId: 1 });
		expect(onRange).toHaveBeenCalledWith(119, 119);
	});

	it("moves the hovered day with the arrow keys and selects it with Enter", async () => {
		const onRange = jest.fn();
		render(
			<TooltipProvider>
				<Timeline days={days(5)} label="chart" markers={[]} onRange={onRange} series={series(5)} />
			</TooltipProvider>,
		);
		const chart = await screen.findByRole("application");
		fireEvent.keyDown(chart, { key: "ArrowRight" });
		fireEvent.keyDown(chart, { key: "ArrowRight" });
		fireEvent.keyDown(chart, { key: "Enter" });
		expect(onRange).toHaveBeenLastCalledWith(1, 1);

		fireEvent.keyDown(chart, { key: "Enter", shiftKey: true });
		fireEvent.keyDown(chart, { key: "ArrowRight" });
		fireEvent.keyDown(chart, { key: "ArrowRight" });
		fireEvent.keyDown(chart, { key: "Enter" });
		expect(onRange).toHaveBeenLastCalledWith(1, 3);
	});
});
