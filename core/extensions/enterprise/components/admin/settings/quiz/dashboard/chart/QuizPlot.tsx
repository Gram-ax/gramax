import { Area, CartesianGrid, ChartContainer, ComposedChart, XAxis, YAxis } from "@ui-kit/Chart";
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { Bar } from "recharts";
import { formatInt } from "../format";

interface PlotBar {
	key: string;
	value: number;
	color: string;
}

type PlotField = {
	name: string;
	color: string;
	format: string;
	title: string;
};

type PlotRow = Record<string, string | number>;

type PlotData = {
	type: "area" | "bar";
	fields: PlotField[];
	rows: PlotRow[];
};

type PlotOptions = {
	height: number;
	formatLabel?: (key: string) => string;
	compact?: boolean;
} & (PlotData | { bars: PlotBar[] });

export type PlotLayout = {
	margin: { top: number; right: number; bottom: number; left: number };
	width: number;
	ends: number[];
};

function toBarData(bars: PlotBar[]): PlotData {
	const colors = [...new Set(bars.map(({ color }) => color))];
	const fields = colors.map((color, index) => ({ name: `value${index}`, color, format: "integer", title: "" }));
	const rows = bars.map(({ key, value, color }) => ({
		key,
		...Object.fromEntries(fields.map((field) => [field.name, field.color === color ? value : 0])),
	}));
	return { type: "bar", fields, rows };
}

export function QuizPlot({ children, ...options }: PlotOptions & { children: (layout: PlotLayout) => ReactNode }) {
	const { compact, formatLabel, height } = options;
	const bars = "bars" in options ? options.bars : undefined;
	const barData = useMemo(() => toBarData(bars ?? []), [bars]);
	const { fields, rows, type } = "bars" in options ? barData : options;
	const gradientPrefix = useId().replace(/:/g, "");
	const containerRef = useRef<HTMLDivElement>(null);
	const [width, setWidth] = useState(0);

	useEffect(() => {
		const el = containerRef.current;
		if (!el) return;
		const observer = new ResizeObserver((entries) => {
			const next = entries[0]?.contentRect.width ?? 0;
			if (next > 0) setWidth(next);
		});
		observer.observe(el);
		return () => observer.disconnect();
	}, []);

	const margin = useMemo(
		() => (compact ? { top: 18, right: 0, bottom: 0, left: 0 } : { top: 26, right: 14, bottom: 28, left: 40 }),
		[compact],
	);

	const layout = useMemo<PlotLayout | null>(() => {
		if (width <= 0 || rows.length === 0) return null;
		const plotWidth = Math.max(0, width - margin.left - margin.right);
		const step = plotWidth / rows.length;
		const ends = rows.map((_, index) => margin.left + step * (index + 1));
		return { ends, margin, width };
	}, [margin, rows, width]);

	const chartConfig = useMemo(
		() => Object.fromEntries(fields.map(({ name, title, color }) => [name, { label: title || name, color }])),
		[fields],
	);

	return (
		<div className="relative min-w-0" ref={containerRef} style={{ height }}>
			<div aria-hidden className="pointer-events-none h-full w-full">
				{rows.length > 0 && fields.length > 0 && (
					<ChartContainer className="h-full w-full" config={chartConfig}>
						<ComposedChart
							data={rows}
							margin={{ top: margin.top, right: margin.right, bottom: compact ? 0 : 4, left: 0 }}
						>
							{type === "area" && (
								<defs>
									{fields.map(({ name, color }) => (
										<linearGradient
											id={`${gradientPrefix}-${name}`}
											key={name}
											x1="0"
											x2="0"
											y1="0"
											y2="1"
										>
											<stop offset="0%" stopColor={color} stopOpacity={0.35} />
											<stop offset="100%" stopColor={color} stopOpacity={0.02} />
										</linearGradient>
									))}
								</defs>
							)}
							{!compact && <CartesianGrid vertical={false} />}
							<XAxis
								axisLine={false}
								dataKey="key"
								height={compact ? 0 : 24}
								hide={compact}
								interval="preserveStartEnd"
								minTickGap={16}
								tickFormatter={(key: string) => formatLabel?.(key) ?? key}
								tickLine={false}
							/>
							<YAxis
								allowDecimals={false}
								axisLine={false}
								hide={compact}
								tickFormatter={formatInt}
								tickLine={false}
								width={compact ? 0 : margin.left}
							/>
							{fields.map((field) =>
								type === "bar" ? (
									<Bar
										dataKey={field.name}
										fill={field.color}
										isAnimationActive={false}
										key={field.name}
										maxBarSize={compact ? 120 : 28}
										stackId="stack"
									/>
								) : (
									<Area
										dataKey={field.name}
										dot={rows.length === 1 ? { r: 3, fill: field.color } : false}
										fill={`url(#${gradientPrefix}-${field.name})`}
										isAnimationActive={false}
										key={field.name}
										stroke={field.color}
										strokeWidth={2}
										type="monotone"
									/>
								),
							)}
						</ComposedChart>
					</ChartContainer>
				)}
			</div>
			{layout && layout.ends.length === rows.length && children(layout)}
		</div>
	);
}

export function plotBounds({ ends, margin }: PlotLayout, index: number) {
	return { from: index === 0 ? margin.left : ends[index - 1], to: ends[index] };
}
