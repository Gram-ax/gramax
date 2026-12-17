import { cn } from "@core-ui/utils/cn";
import { useDirectoryNames } from "@ext/enterprise/components/admin/hooks/useDirectoryNames";
import t from "@ext/localization/locale/translate";
import { EmptyState } from "@ui-kit/EmptyState";
import { InlineError } from "@ui-kit/InlineError";
import { useEffect, useMemo, useState } from "react";
import { attemptSiblings } from "../../analytics/attemptSiblings";
import type { FormData } from "../../analytics/types";
import { type AttemptRef, AttemptSheet } from "../../components/attempt/AttemptSheet";
import { DashboardSection } from "../DashboardSection";
import { FormAttemptsSection } from "../FormAttemptsSection";
import { FormExportMenu } from "../FormExportMenu";
import { formatInt } from "../format";
import { QuizDashboardHeader } from "../QuizDashboardHeader";
import type { DashboardScope } from "../useDashboardScope";
import { answerFiltersSection } from "./answerFiltersSection";
import { questionNumberOf } from "./questionOptions";
import { SurveyChartCard } from "./SurveyChartCard";
import { SurveyCompareTable } from "./SurveyCompareTable";
import { SurveyKpis } from "./SurveyKpis";
import { SurveyQuestionCard } from "./SurveyQuestionCard";
import { useSurveyDashboard } from "./useSurveyDashboard";

const NO_SELECTION: ReadonlySet<string> = new Set();

interface SurveyDashboardProps {
	data: FormData;
	title: string;
	scope: DashboardScope;
	isLoading: boolean;
	hasError: boolean;
	onRetry: () => void;
	onBack: () => void;
}

export const SurveyDashboard = ({ data, title, scope, isLoading, hasError, onRetry, onBack }: SurveyDashboardProps) => {
	const [attempt, setAttempt] = useState<AttemptRef | null>(null);
	const { learn, nameOf } = useDirectoryNames();
	useEffect(() => void learn(data.answers.map((answer) => answer.userMail)), [learn, data.answers]);
	const siblingsOf = useMemo(() => attemptSiblings(data), [data]);
	const model = useSurveyDashboard({ data, version: scope.version, range: scope.range });
	const numberOf = questionNumberOf(data);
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
				filters={[answerFiltersSection(model.activeFilters, model.toggle, model.clear)]}
				isLoading={isLoading}
				mode="survey"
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
						<div className="flex flex-col gap-3">
							<SurveyKpis kpis={model.kpis} />
							<SurveyChartCard model={model} numberOf={numberOf} scope={scope} />
						</div>
						<SurveyCompareTable
							answers={model.lineBase}
							choiceQuestions={model.choiceQuestions}
							data={data}
							groups={model.groups}
							lineQuestion={model.lineQuestion}
							onToggle={model.toggle}
							selected={(model.lineQuestion && model.filter.get(model.lineQuestion.id)) || NO_SELECTION}
						/>
						<SurveyQuestionCard
							active={model.activeCard}
							cards={model.cards}
							nameOf={nameOf}
							onOpenAttempt={(id, userMail) =>
								setAttempt({
									id,
									userMail,
									userName: nameOf(userMail) || undefined,
									title,
									isSurvey: true,
									attempts: siblingsOf(userMail),
								})
							}
							onSelect={model.selectQuestion}
							onToggle={model.toggle}
						/>
						<DashboardSection
							count={formatInt(model.total)}
							title={t("enterprise.admin.quiz.dashboard.answers.title")}
						>
							<FormAttemptsSection
								articleId={data.articleId}
								range={scope.range}
								siblingsOf={siblingsOf}
								version={scope.version}
							/>
						</DashboardSection>
					</>
				)}
			</div>
			<AttemptSheet attempt={attempt} onClose={() => setAttempt(null)} />
		</>
	);
};
