import t, { pluralize } from "@ext/localization/locale/translate";
import type { QuestionResult } from "@ext/markdown/elements/question/types";
import { Badge } from "@ui-kit/Badge";

const base = "enterprise.admin.quiz.test-info";

interface ScoreSummaryProps {
	results: QuestionResult[];
	passed?: boolean | null;
}

const ScoreSummary = ({ results, passed }: ScoreSummaryProps) => {
	const correctCount = results.filter((result) => result.isCorrect).length;
	return (
		<>
			<span>
				{t(`${base}.correct-answers-count`)}:{" "}
				<b className="font-semibold">
					{correctCount} {t(`${base}.of`)} {results.length}
				</b>{" "}
				({((correctCount / results.length) * 100).toFixed()}%)
			</span>
			{passed !== null && passed !== undefined && (
				<Badge focus="low" size="sm" status={passed ? "success" : "error"}>
					{t(passed ? `${base}.passed` : `${base}.failed`)}
				</Badge>
			)}
		</>
	);
};

interface AnsweredSummaryProps {
	answeredCount: number;
	shownCount: number;
	hiddenCount: number;
}

const AnsweredSummary = ({ answeredCount, shownCount, hiddenCount }: AnsweredSummaryProps) => (
	<>
		<span>
			{t(`${base}.answers-count`)}:{" "}
			<b className="font-semibold">
				{answeredCount} {t(`${base}.of`)} {shownCount}
			</b>
		</span>
		{hiddenCount > 0 && (
			<span className="text-muted">
				·{" "}
				{pluralize(hiddenCount, {
					one: t(`${base}.not-shown.one`),
					few: t(`${base}.not-shown.few`),
					many: t(`${base}.not-shown.many`),
				})}
			</span>
		)}
	</>
);

interface QuestionsSummaryProps extends AnsweredSummaryProps {
	scoredResults: QuestionResult[] | null;
	passed?: boolean | null;
}

export const QuestionsSummary = ({ scoredResults, passed, ...counts }: QuestionsSummaryProps) => (
	<div className="mb-1 flex flex-wrap items-center gap-2 text-primary-fg">
		{scoredResults?.length ? (
			<ScoreSummary passed={passed} results={scoredResults} />
		) : (
			<AnsweredSummary {...counts} />
		)}
	</div>
);
