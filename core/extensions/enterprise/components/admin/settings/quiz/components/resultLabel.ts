import type { QuizTest } from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import t from "@ext/localization/locale/translate";

const NO_RESULT_TEXT = "—";

export const resultLabel = (row: QuizTest): { text: string; score?: string } => {
	if (!row.timed_out && (row.test_mode === "survey" || row.successful === null)) return { text: NO_RESULT_TEXT };
	return {
		text: row.timed_out
			? t("enterprise.admin.quiz.timed-out")
			: row.successful
				? t("enterprise.admin.passed")
				: t("enterprise.admin.failed"),
		...(row.score === null
			? {}
			: {
					score: t("enterprise.admin.quiz.users-test-table.result.score", {
						score: row.score,
						total: row.scored_count,
					}),
				}),
	};
};
