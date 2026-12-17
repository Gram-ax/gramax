import t from "@ext/localization/locale/translate";
import { getCachedSetting } from "@ext/settings/logic/cachedSettingsStore";
import {
	Area,
	CartesianGrid,
	ChartContainer,
	ChartTooltip,
	ChartTooltipContent,
	ComposedChart,
	Line,
	XAxis,
	YAxis,
} from "@ui-kit/Chart";
import { useId, useMemo } from "react";
import type { ChartPoint, ChartValueField } from "./configs/MetricsChartConfig.interface";

const PLOT_HEIGHT_CLASS = "h-[300px]";
const COUNTS_AXIS_WIDTH = 60;
const SHARES_AXIS_WIDTH = 44;
const SHARE_TICKS = [0, 25, 50, 75, 100];

const formatCount = (value: number) => new Intl.NumberFormat(getCachedSetting("general.language")).format(value);
const formatCountShort = (value: number) =>
	new Intl.NumberFormat(getCachedSetting("general.language"), {
		notation: "compact",
		maximumFractionDigits: 1,
	}).format(value);
const formatShare = (value: number) =>
	`${new Intl.NumberFormat(getCachedSetting("general.language"), { maximumFractionDigits: 1 }).format(value)}%`;

interface MetricsChartPlotProps<TField extends string> {
	points: ChartPoint<TField>[];
	fields: ChartValueField<TField>[];
	colors: Record<TField, string>;
	getPointTotal?: (point: ChartPoint<TField>) => number;
}

/** Counts are areas on the left axis, shares are lines on the right one, from 0 to 100%. */
const MetricsChartPlot = <TField extends string>({
	points,
	fields,
	colors,
	getPointTotal,
}: MetricsChartPlotProps<TField>) => {
	const gradientPrefix = useId().replace(/:/g, "");
	const chartConfig = useMemo(
		() =>
			Object.fromEntries(
				fields.map(({ name, title, format }) => [
					name,
					{
						label: title,
						color: colors[name],
						formatValue: format === "percent" ? formatShare : formatCount,
					},
				]),
			),
		[fields, colors],
	);

	if (!fields.length) return <div className={PLOT_HEIGHT_CLASS} />;

	const counts = fields.filter((field) => field.format === "integer");
	const shares = fields.filter((field) => field.format === "percent");
	const isShare = (dataKey: unknown) => shares.some(({ name }) => name === dataKey);

	return (
		<ChartContainer className={`${PLOT_HEIGHT_CLASS} w-full`} config={chartConfig}>
			<ComposedChart data={points} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
				<defs>
					{counts.map(({ name }) => (
						<linearGradient id={`${gradientPrefix}-${name}`} key={name} x1="0" x2="0" y1="0" y2="1">
							<stop offset="0%" stopColor={`var(--color-${name})`} stopOpacity={0.35} />
							<stop offset="100%" stopColor={`var(--color-${name})`} stopOpacity={0.02} />
						</linearGradient>
					))}
				</defs>
				<CartesianGrid vertical={false} />
				<XAxis
					axisLine={false}
					dataKey="date"
					interval="preserveStartEnd"
					minTickGap={16}
					tickLine={false}
					tickMargin={8}
				/>
				{counts.length > 0 && (
					<YAxis
						allowDecimals={false}
						axisLine={false}
						tickCount={SHARE_TICKS.length}
						tickFormatter={formatCountShort}
						tickLine={false}
						width={COUNTS_AXIS_WIDTH}
						yAxisId="counts"
					/>
				)}
				{shares.length > 0 && (
					<YAxis
						axisLine={false}
						domain={[0, 100]}
						orientation="right"
						tickFormatter={(value: number) => `${value}%`}
						tickLine={false}
						ticks={SHARE_TICKS}
						width={SHARES_AXIS_WIDTH}
						yAxisId="shares"
					/>
				)}
				<ChartTooltip
					content={
						<ChartTooltipContent
							compareItems={(a, b) =>
								Number(isShare(a.dataKey)) - Number(isShare(b.dataKey)) || b.value - a.value
							}
							summary={
								getPointTotal &&
								((point) => ({
									label: t("metrics.chart.total"),
									value: formatCount(getPointTotal(point)),
								}))
							}
						/>
					}
					isAnimationActive={false}
				/>
				{counts.map(({ name }) => (
					<Area
						dataKey={name}
						fill={`url(#${gradientPrefix}-${name})`}
						isAnimationActive={false}
						key={name}
						stroke={`var(--color-${name})`}
						strokeWidth={2}
						type="monotone"
						yAxisId="counts"
					/>
				))}
				{shares.map(({ name }) => (
					<Line
						dataKey={name}
						dot={{ r: 2, fill: `var(--color-${name})` }}
						isAnimationActive={false}
						key={name}
						stroke={`var(--color-${name})`}
						strokeWidth={2}
						type="monotone"
						yAxisId="shares"
					/>
				))}
			</ComposedChart>
		</ChartContainer>
	);
};

export default MetricsChartPlot;
