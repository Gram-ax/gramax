import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { ChartContext } from "./ChartContext";
import { ChartTooltipContent } from "./ChartTooltip";

const config = {
	views: { label: "Просмотры", color: "#60A5FA" },
	ctr: { label: "CTR", color: "#34D399", formatValue: (value: number) => `${value}%` },
};

const item = (dataKey: string, value: number) => ({ dataKey, value, color: "#000", payload: { views: 7, ctr: 0 } });

const renderTooltip = (props: Parameters<typeof ChartTooltipContent>[0]) =>
	render(
		<TooltipProvider>
			<ChartContext.Provider value={config}>
				<ChartTooltipContent {...props} />
			</ChartContext.Provider>
		</TooltipProvider>,
	);

describe("ChartTooltipContent", () => {
	test("names each line by the config and shows its value in the line's own format", () => {
		renderTooltip({ active: true, label: "01.10", payload: [item("views", 7), item("ctr", 45)] });

		expect(screen.getAllByText("01.10")).toBeTruthy();
		expect(screen.getAllByText("Просмотры")).toBeTruthy();
		expect(screen.getAllByText("7")).toBeTruthy();
		expect(screen.getAllByText("45%")).toBeTruthy();
	});

	test("a line at zero keeps its value", () => {
		renderTooltip({ active: true, label: "01.10", payload: [item("ctr", 0)] });

		expect(screen.getAllByText("0%")).toBeTruthy();
	});

	test("the summary row is built from the whole row, hidden lines included", () => {
		renderTooltip({
			active: true,
			label: "01.10",
			payload: [item("ctr", 0)],
			summary: (row) => ({ label: "Итого", value: String(row.views + row.ctr) }),
		});

		expect(screen.getAllByText("Итого")).toBeTruthy();
		expect(screen.getAllByText("7")).toBeTruthy();
	});

	test("orders the rows by the given comparison", () => {
		renderTooltip({
			active: true,
			label: "01.10",
			payload: [item("views", 7), item("ctr", 45)],
			compareItems: (a, b) => b.value - a.value,
		});

		const rows = screen.getAllByText(/^(Просмотры|CTR)$/).map((row) => row.textContent);
		// Radix repeats the content for screen readers.
		expect(rows.slice(0, 2)).toEqual(["CTR", "Просмотры"]);
	});

	test("a dot takes its color from the config: the portaled tooltip sees no variables of the chart", () => {
		renderTooltip({ active: true, label: "01.10", payload: [item("views", 7)] });

		const dot = document.querySelector<HTMLElement>(
			"[role=tooltip] span, [data-radix-popper-content-wrapper] .rounded-full",
		);
		expect(dot?.style.backgroundColor).toBe("rgb(96, 165, 250)");
	});

	test("draws nothing while the pointer is away from the chart", () => {
		const { container } = renderTooltip({ active: false, payload: [item("views", 7)] });

		expect(container.textContent).toBe("");
	});
});
