import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import MetricsExportActionsMenu from "@ext/enterprise/components/admin/settings/metrics/export/MetricsExportActionsMenu";
import t from "@ext/localization/locale/translate";
import { ALL_QUIZ_RESULTS } from "../components/QuizTableControls";
import type { AnswersRange } from "./useFormAnswers";

interface FormExportMenuProps {
	articleId: number;
	version: string | null;
	range: AnswersRange;
	disabled?: boolean;
}

export const FormExportMenu = ({ articleId, version, range, disabled = false }: FormExportMenuProps) => {
	const { exportQuizResults } = useSettings();

	return (
		<MetricsExportActionsMenu
			disabled={disabled}
			fileName={`quiz-results-${articleId}-${new Date().toISOString().slice(0, 10)}`}
			onExport={(format, locale, signal) =>
				exportQuizResults(
					{
						format,
						locale,
						filters: {
							users: [],
							tests: [],
							result: ALL_QUIZ_RESULTS,
							articleId,
							hash: version ?? undefined,
							from: range.from,
							to: range.to,
						},
					},
					signal,
				)
			}
			titles={{
				process: t("enterprise.admin.quiz.export.process"),
				error: t("enterprise.admin.quiz.export.error"),
			}}
		/>
	);
};
