import { useMemo } from "react";
import type { SiblingsOf } from "../analytics/attemptSiblings";
import { QuizTestsTable } from "../components/QuizTestsTable";
import type { QuizTest } from "../types/QuizComponentTypes";
import type { AnswersRange } from "./useFormAnswers";

interface FormAttemptsSectionProps {
	articleId: number;
	version: string | null;
	range: AnswersRange;
	narrowTo?: { from: Date; to: Date };
	extraFilter?: (row: QuizTest) => boolean;
	siblingsOf?: SiblingsOf;
	flaggedQuestionIds?: ReadonlySet<string>;
}

const later = (a?: Date, b?: Date) => (a && b ? (a > b ? a : b) : (a ?? b));
const earlier = (a?: Date, b?: Date) => (a && b ? (a < b ? a : b) : (a ?? b));

export const FormAttemptsSection = ({
	articleId,
	version,
	range,
	narrowTo,
	extraFilter,
	siblingsOf,
	flaggedQuestionIds,
}: FormAttemptsSectionProps) => {
	const fromMs = later(range.from, narrowTo?.from)?.getTime();
	const toMs = earlier(range.to, narrowTo?.to)?.getTime();
	const fixedFilters = useMemo(
		() => ({
			articleId,
			hash: version ?? undefined,
			from: fromMs === undefined ? undefined : new Date(fromMs),
			to: toMs === undefined ? undefined : new Date(toMs),
		}),
		[articleId, version, fromMs, toMs],
	);

	return (
		<div className="h-96">
			<QuizTestsTable
				extraFilter={extraFilter}
				fixedFilters={fixedFilters}
				flaggedQuestionIds={flaggedQuestionIds}
				isHealthy
				siblingsOf={siblingsOf}
			/>
		</div>
	);
};
