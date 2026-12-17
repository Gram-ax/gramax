import { correctRange, formatCorrectRange } from "@ext/enterprise/components/admin/settings/quiz/analytics/correctKey";
import { getAnswerType } from "@ext/markdown/elements/question/logic/questionTypeTraits";
import { formatQuizAnswerValue } from "@ext/quiz/logic/formatQuizAnswerValue";
import { formatNumericValue } from "@ext/quiz/logic/numericAnswer";
import { type BodyProps, CorrectNote, Field, verdictClass } from "./Field";

export const NumberBody = ({ question, values, result }: BodyProps) => {
	const value = Object.values(values)[0];
	const range = correctRange(question);
	return (
		<div className="flex flex-col gap-1">
			<Field>
				<span className={verdictClass(result?.isCorrect)}>
					{formatQuizAnswerValue(getAnswerType(question.type), value, question) ?? "—"}
				</span>
			</Field>
			<CorrectNote show={result?.isCorrect === false}>
				{range ? formatCorrectRange(range, (number) => formatNumericValue(number, question.unit)) : null}
			</CorrectNote>
		</div>
	);
};
