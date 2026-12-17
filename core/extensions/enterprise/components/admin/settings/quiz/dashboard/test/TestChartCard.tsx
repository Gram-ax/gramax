import t from "@ext/localization/locale/translate";
import { CHART_COLORS } from "@ui-kit/Chart/colors";
import { useCallback, useState } from "react";
import { ChartCard } from "../chart/ChartCard";
import { CumulativeToggle } from "../chart/CumulativeToggle";
import { QuizPlot } from "../chart/QuizPlot";
import { SeriesLegend } from "../chart/SeriesLegend";
import { TimelinePeriodOverlay } from "../chart/TimelinePeriodOverlay";
import { useChartPeriod } from "../chart/useChartPeriod";
import { type ChartSeries, useTimelinePlot } from "../chart/useTimelinePlot";
import type { DashboardScope } from "../useDashboardScope";
import type { TestDashboardModel } from "./useTestDashboard";

const base = "enterprise.admin.quiz.dashboard.test.chart";

const useChartSeries = (model: TestDashboardModel, isCumulative: boolean): ChartSeries[] => {
	const { chart, mode } = model;
	if (isCumulative)
		return [
			{
				key: "took",
				name: t(mode === "all" ? `${base}.attempts` : `${base}.took`),
				color: CHART_COLORS.blue,
				values: chart.cumulative.map((point) => point.took),
			},
			{
				key: "passed",
				name: t(`${base}.passed-of-them`),
				color: CHART_COLORS.green,
				values: chart.cumulative.map((point) => point.passed),
			},
		];
	return [
		{
			key: "passed",
			name: t(`${base}.passed`),
			color: CHART_COLORS.green,
			values: chart.daily.map((point) => point.passed),
		},
		{
			key: "failed",
			name: t(`${base}.failed`),
			color: CHART_COLORS.red,
			values: chart.daily.map((point) => point.failed),
		},
	];
};

export const TestChartCard = ({ model, scope }: { model: TestDashboardModel; scope: DashboardScope }) => {
	const onRange = useChartPeriod(scope, model.chart.days);
	const [isCumulative, setCumulative] = useState(true);
	const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
	const series = useChartSeries(model, isCumulative);
	const visible = series.filter((item) => !hidden.has(item.key));
	const stacked = !isCumulative;
	const plot = useTimelinePlot(model.chart.days, visible, stacked);
	const toggle = useCallback(
		(key: string) =>
			setHidden((prev) => {
				const next = new Set(prev);
				if (!next.delete(key)) next.add(key);
				return next;
			}),
		[],
	);
	return (
		<ChartCard
			title={t(`${base}.title`)}
			tools={
				<>
					<CumulativeToggle cumulative={isCumulative} onChange={setCumulative} />
				</>
			}
		>
			<QuizPlot {...plot}>
				{(layout) => (
					<TimelinePeriodOverlay
						days={model.chart.days}
						label={t(`${base}.title`)}
						layout={layout}
						markers={model.chart.markers}
						onRange={onRange}
						series={visible}
						stacked={stacked}
					/>
				)}
			</QuizPlot>
			<SeriesLegend hidden={hidden} items={series} onToggle={toggle} />
		</ChartCard>
	);
};
