import type { QuizStoredQuestion } from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import t from "@ext/localization/locale/translate";
import type { StoredAnswer } from "@ext/markdown/elements/answer/types";
import type { QuestionResult } from "@ext/markdown/elements/question/types";
import { Icon } from "@ui-kit/Icon";
import { AnswerBody } from "./AnswerBody";
import { Dot, QuestionStep, StepNote, type Tone } from "./QuestionStep";
import { hasAnswer } from "./useAttemptResults";

const base = "enterprise.admin.quiz.test-info";

interface ShownQuestionProps {
	question: QuizStoredQuestion;
	number: number;
	values: StoredAnswer;
	result: QuestionResult | undefined;
	scored: boolean;
	flagged: boolean;
}

export const ShownQuestion = ({ question, number, values, result, scored, flagged }: ShownQuestionProps) => {
	const isNull = !scored || !result || result.isCorrect === null;
	const isEmpty = !hasAnswer(values);
	const tone: Tone = isEmpty ? "muted" : isNull ? "info" : result.isCorrect ? "ok" : "no";
	const suffix = scored && isNull ? ` · ${t(`${base}.not-scored`)}` : undefined;

	return (
		<QuestionStep dot={<Dot tone={tone}>{number}</Dot>} question={question} suffix={suffix}>
			{isEmpty ? (
				<StepNote>
					{t(`${base}.no-answer`)}
					{question.required ? "" : ` — ${t(`${base}.optional`)}`}
				</StepNote>
			) : (
				<AnswerBody isNull={isNull} question={question} result={result} values={values} />
			)}
			{scored && flagged && (
				<span className="flex items-center gap-1.5 text-sm text-status-error">
					<Icon icon="octagon-alert" size="sm" />
					{t(`${base}.flagged-key`)}
				</span>
			)}
		</QuestionStep>
	);
};
