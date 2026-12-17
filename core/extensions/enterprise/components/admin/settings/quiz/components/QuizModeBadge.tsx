import t from "@ext/localization/locale/translate";
import type { QuizMode } from "@ext/quiz/models/types";
import { Badge } from "@ui-kit/Badge";

export const QuizModeBadge = ({ mode }: { mode: QuizMode }) => (
	<Badge focus="low" size="sm">
		{mode === "survey" ? t("enterprise.admin.quiz.forms.type-survey") : t("enterprise.admin.quiz.forms.type-test")}
	</Badge>
);
