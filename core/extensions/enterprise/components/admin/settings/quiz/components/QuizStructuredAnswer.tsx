import { cn } from "@core-ui/utils/cn";
import type { QuizStoredQuestion } from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import t from "@ext/localization/locale/translate";
import { getAnswerType, hasNumberValue } from "@ext/markdown/elements/question/logic/questionTypeTraits";
import type { QuestionResult, QuestionType } from "@ext/markdown/elements/question/types";
import { formatQuizAnswerValue, formatRanking, formatTextFields } from "@ext/quiz/logic/formatQuizAnswerValue";
import { MATRIX_NOT_APPLICABLE, toColumnList } from "@ext/quiz/logic/matrixValues";
import { formatNumericValue } from "@ext/quiz/logic/numericAnswer";

interface StructuredAnswerProps {
	question: QuizStoredQuestion;
	values: Record<string, unknown>;
	result?: QuestionResult;
}

const resultClassName = (isCorrect: boolean | null | undefined) =>
	cn(isCorrect === true && "text-status-success", isCorrect === false && "text-status-error");

const CorrectNote = ({ result, children }: { result?: QuestionResult; children: string | null }) =>
	result?.isCorrect === false && children ? (
		<span className="text-sm text-status-success">
			{t("quiz.select.correct")}: {children}
		</span>
	) : null;

const NumberValue = ({ question, values, result }: StructuredAnswerProps) => {
	const score = Object.values(values)[0];
	return (
		<>
			<span className={resultClassName(result?.isCorrect)}>
				{formatQuizAnswerValue(getAnswerType(question.type), score, question) ?? "—"}
			</span>
			<CorrectNote result={result}>
				{question.correctValue == null ? null : formatNumericValue(question.correctValue, question.unit)}
			</CorrectNote>
		</>
	);
};

const RankingValue = ({ question, values, result }: StructuredAnswerProps) => (
	<>
		<span className={resultClassName(result?.isCorrect)}>{formatRanking(question.answers, values) ?? "—"}</span>
		<CorrectNote result={result}>{formatRanking(question.answers, result?.correctValues ?? {})}</CorrectNote>
	</>
);

const MatrixValue = ({ question, values, result }: StructuredAnswerProps) => {
	const titles = new Map((question.columns ?? []).map((column) => [column.id, column.title]));
	titles.set(MATRIX_NOT_APPLICABLE, t("quiz.matrix.not-applicable"));
	const titlesOf = (value: unknown) =>
		toColumnList(typeof value === "string" ? value.split(",") : value)
			.map((id) => titles.get(id))
			.filter(Boolean)
			.join(", ");
	return (
		<table className="text-sm">
			<tbody>
				{question.answers.map((row) => {
					const correct = result?.correctValues?.[row.id];
					const chosen = titlesOf(values[row.id]);
					const expected = correct === undefined ? undefined : titlesOf(correct);
					return (
						<tr key={row.id}>
							<th className="py-0.5 pr-3 text-left font-normal text-muted" scope="row">
								{row.title}
							</th>
							<td className={resultClassName(expected === undefined ? undefined : expected === chosen)}>
								{chosen || "—"}
								{expected !== undefined && expected !== chosen && (
									<span className="ml-2 text-status-success">({expected})</span>
								)}
							</td>
						</tr>
					);
				})}
			</tbody>
		</table>
	);
};

const TextValue = ({ question, values }: StructuredAnswerProps) => (
	<span>{formatTextFields(question.answers, values) ?? "—"}</span>
);

export const hasStructuredAnswer = (type: QuestionType) =>
	hasNumberValue(type) || type === "ranking" || type === "matrix" || type === "text";

export const QuizStructuredAnswer = (props: StructuredAnswerProps) => {
	const { type } = props.question;
	const Value = hasNumberValue(type)
		? NumberValue
		: type === "ranking"
			? RankingValue
			: type === "matrix"
				? MatrixValue
				: TextValue;
	return (
		<div className="flex flex-col gap-1">
			<Value {...props} />
		</div>
	);
};
