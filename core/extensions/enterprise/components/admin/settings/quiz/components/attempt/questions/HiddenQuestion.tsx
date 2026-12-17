import {
	formatCondition,
	questionCondition,
} from "@ext/enterprise/components/admin/settings/quiz/dashboard/survey/questionCondition";
import type { QuizStoredQuestion } from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import t from "@ext/localization/locale/translate";
import { Badge } from "@ui-kit/Badge";
import { Dot, QuestionStep, StepNote } from "./QuestionStep";

interface HiddenQuestionProps {
	question: QuizStoredQuestion;
	questions: QuizStoredQuestion[];
}

export const HiddenQuestion = ({ question, questions }: HiddenQuestionProps) => (
	<QuestionStep dot={<Dot tone="muted">–</Dot>} muted question={question}>
		<Badge className="w-fit" focus="low" size="sm">
			{t("enterprise.admin.quiz.test-info.hidden")}
		</Badge>
		<StepNote>
			{t("enterprise.admin.quiz.dashboard.card.condition", {
				condition: formatCondition(questionCondition(question, questions)),
			})}
		</StepNote>
	</QuestionStep>
);
