import t from "@ext/localization/locale/translate";
import { ChartCard } from "../chart/ChartCard";
import { CumulativeToggle } from "../chart/CumulativeToggle";
import { QuizPlot } from "../chart/QuizPlot";
import { SeriesLegend } from "../chart/SeriesLegend";
import { TimelinePeriodOverlay } from "../chart/TimelinePeriodOverlay";
import { useChartPeriod } from "../chart/useChartPeriod";
import { useTimelinePlot } from "../chart/useTimelinePlot";
import type { DashboardScope } from "../useDashboardScope";
import { QuestionSelect } from "./QuestionSelect";
import { numberedOptions } from "./questionOptions";
import type { SurveyDashboardModel } from "./useSurveyDashboard";

const ALL = "all";

export const SurveyChartCard = ({
	model,
	numberOf,
	scope,
}: {
	model: SurveyDashboardModel;
	numberOf: (id: string) => number;
	scope: DashboardScope;
}) => {
	const onRange = useChartPeriod(scope, model.chart.days);
	const visible = model.chart.series.filter((item) => !model.hidden.has(item.key));
	const stacked = !model.isCumulative;
	const plot = useTimelinePlot(model.chart.days, visible, stacked);
	const options = [
		{ value: ALL, label: t("enterprise.admin.quiz.dashboard.chart.all-answers") },
		...numberedOptions(model.choiceQuestions, (question) => numberOf(question.id)),
	];
	return (
		<ChartCard
			title={t("enterprise.admin.quiz.dashboard.chart.title")}
			tools={
				<>
					{model.choiceQuestions.length > 0 && (
						<QuestionSelect
							label={t("enterprise.admin.quiz.dashboard.chart.lines")}
							onChange={(value) => model.selectLine(value === ALL ? null : value)}
							options={options}
							value={model.lineQuestion?.id ?? ALL}
						/>
					)}
					<CumulativeToggle cumulative={model.isCumulative} onChange={model.setCumulative} />
				</>
			}
		>
			<QuizPlot {...plot}>
				{(layout) => (
					<TimelinePeriodOverlay
						days={model.chart.days}
						label={t("enterprise.admin.quiz.dashboard.chart.title")}
						layout={layout}
						markers={model.chart.markers}
						onRange={onRange}
						series={visible}
						stacked={stacked}
					/>
				)}
			</QuizPlot>
			{model.chart.series.length > 1 && (
				<SeriesLegend hidden={model.hidden} items={model.chart.series} onToggle={model.toggleSeries} />
			)}
		</ChartCard>
	);
};
