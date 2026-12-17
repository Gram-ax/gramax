import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { CHART_COLORS } from "@ui-kit/Chart/colors";
import { EmptyState } from "@ui-kit/EmptyState";
import { InlineError } from "@ui-kit/InlineError";
import { useMemo } from "react";
import { attemptSiblings } from "../../analytics/attemptSiblings";
import type { FormData } from "../../analytics/types";
import { ChartCard } from "../chart/ChartCard";
import { QuizPlot } from "../chart/QuizPlot";
import { FormAttemptsSection } from "../FormAttemptsSection";
import { FormExportMenu } from "../FormExportMenu";
import { QuizDashboardHeader } from "../QuizDashboardHeader";
import type { DashboardScope } from "../useDashboardScope";
import { AttemptsSlot } from "./AttemptsSlot";
import { attemptModeSection } from "./attemptModeSection";
import { QuestionSheet } from "./QuestionSheet";
import { QuestionsCard } from "./QuestionsCard";
import { RecalcBanner } from "./RecalcBanner";
import { countScores, ScoreBucketFilters, ScoreThreshold, ScoreTotals } from "./ScoreDistributionControls";
import { TestChartCard } from "./TestChartCard";
import { TestKpis } from "./TestKpis";
import { useTestDashboard } from "./useTestDashboard";
import { WeeksTable } from "./WeeksTable";

interface TestDashboardProps {
	data: FormData;
	title: string;
	scope: DashboardScope;
	isLoading: boolean;
	hasError: boolean;
	onRetry: () => void;
	onBack: () => void;
}

export const TestDashboard = ({ data, title, scope, isLoading, hasError, onRetry, onBack }: TestDashboardProps) => {
	const siblingsOf = useMemo(() => attemptSiblings(data), [data]);
	const model = useTestDashboard({ data, version: scope.version, range: scope.range });
	const sheetRow = model.rows.find((row) => row.question.id === model.sheetQuestionId) ?? null;
	const { histogram, histogramBin, maxThreshold } = model;
	const threshold = model.threshold ?? maxThreshold;
	const bars = useMemo(
		() =>
			histogram.map((bucket) => ({
				key: String(bucket.score),
				value: countScores(bucket),
				color:
					(bucket.score >= threshold ? CHART_COLORS.green : CHART_COLORS.red) +
					(histogramBin !== null && histogramBin !== bucket.score ? "59" : ""),
			})),
		[histogram, histogramBin, threshold],
	);

	return (
		<>
			<QuizDashboardHeader
				exportSlot={
					<FormExportMenu
						articleId={data.articleId}
						disabled={isLoading}
						range={scope.range}
						version={scope.version}
					/>
				}
				filters={[attemptModeSection(model.mode, model.setMode)]}
				isLoading={isLoading}
				mode="test"
				onBack={onBack}
				scope={scope}
				title={title}
				versions={data.versions}
			/>
			<div
				aria-busy={isLoading}
				className={cn(
					"flex flex-col gap-8 *:shrink-0 transition-opacity motion-reduce:transition-none",
					isLoading && "opacity-60",
				)}
			>
				{hasError && (
					<InlineError
						action={{ text: t("try-again"), onClick: onRetry }}
						title={t("enterprise.admin.quiz.dashboard.load-error")}
					/>
				)}
				{model.isEmpty ? (
					<EmptyState>
						<span>{t("enterprise.admin.quiz.dashboard.empty")}</span>
						<span className="text-sm text-muted">{t("enterprise.admin.quiz.dashboard.empty-hint")}</span>
					</EmptyState>
				) : (
					<>
						<RecalcBanner onReset={model.reset} visible={model.isRecalculated} />
						<div className="flex flex-col gap-3">
							<TestKpis kpis={model.kpis} showDuration={model.showDuration} />
							<TestChartCard model={model} scope={scope} />
						</div>
						<WeeksTable
							onToggle={model.toggleWeek}
							selected={model.week}
							totals={model.kpis}
							weeks={model.weeks}
						/>
						<div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
							<ChartCard title={t("enterprise.admin.quiz.dashboard.test.histogram.title")}>
								<ScoreThreshold
									disabled={isLoading}
									max={maxThreshold}
									onThreshold={(value) => model.setThreshold(value >= maxThreshold ? null : value)}
									threshold={threshold}
								/>
								<QuizPlot bars={bars} height={220}>
									{(layout) => (
										<ScoreBucketFilters
											histogram={histogram}
											layout={layout}
											max={maxThreshold}
											onToggle={model.toggleBin}
											selected={histogramBin}
											threshold={threshold}
										/>
									)}
								</QuizPlot>
								<ScoreTotals histogram={histogram} />
							</ChartCard>
							<QuestionsCard onOpen={model.openQuestion} rows={model.rows} unscored={model.unscored} />
						</div>
						<AttemptsSlot count={model.kpis.attemptsTotal}>
							<FormAttemptsSection
								articleId={data.articleId}
								extraFilter={model.attemptsRowFilter}
								flaggedQuestionIds={model.flaggedQuestionIds}
								narrowTo={model.attemptsWeek}
								range={scope.range}
								siblingsOf={siblingsOf}
								version={scope.version}
							/>
						</AttemptsSlot>
						<QuestionSheet
							answers={model.units}
							data={data}
							isOpen={model.isSheetOpen}
							onClose={model.closeQuestion}
							passRate={model.kpis.passRate}
							previewKey={model.previewKey}
							row={sheetRow}
						/>
					</>
				)}
			</div>
		</>
	);
};
