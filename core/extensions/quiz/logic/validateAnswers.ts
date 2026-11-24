import type { CheckAnswer } from "@ext/markdown/elements/answer/types";
import { hasNumberValue } from "@ext/markdown/elements/question/logic/questionTypeTraits";
import type { Question } from "@ext/markdown/elements/question/types";
import { textFieldSchema } from "@ext/quiz/logic/fieldFormat";
import { MATRIX_NOT_APPLICABLE } from "@ext/quiz/logic/matrixValues";
import { numericValueSchema, resolveNumericSettings } from "@ext/quiz/logic/numericAnswer";
import { z } from "zod";

export const getRankingCount = (question: Pick<Question, "rankCount">, total: number) =>
	Math.min(question.rankCount ?? total, total);

const isPermutation = (positions: number[]) =>
	new Set(positions).size === positions.length && positions.every((position) => position <= positions.length);

const rankingSchema = (question: Question) => {
	const count = getRankingCount(question, Object.keys(question.answers).length);
	return z
		.record(z.number().int().positive())
		.transform((positions) => Object.values(positions))
		.refine((positions) => positions.length === count && isPermutation(positions));
};

const matrixSchema = (question: Question) => {
	const columns = new Set((question.columns ?? []).map((column) => column.id));
	if (question.notApplicable) columns.add(MATRIX_NOT_APPLICABLE);
	const column = z.string().refine((id) => columns.has(id));
	if (!question.multiple) return z.record(column);
	return z.record(
		z
			.array(column)
			.min(question.minPerRow ?? 1)
			.max(question.maxPerRow ?? columns.size)
			.refine((chosen) => new Set(chosen).size === chosen.length),
	);
};

const textFieldsSchema = (question: Question) =>
	z
		.object(Object.fromEntries(Object.values(question.answers).map((field) => [field.id, textFieldSchema(field)])))
		.passthrough();

export const getAnswerSchema = (question: Question): z.ZodTypeAny => {
	if (hasNumberValue(question.type))
		return z.record(numericValueSchema(resolveNumericSettings(question.type, question)));
	if (question.type === "ranking") return rankingSchema(question);
	if (question.type === "matrix") return matrixSchema(question);
	if (question.type === "text") return textFieldsSchema(question);
	return z.record(z.unknown());
};

export const findInvalidAnswers = (
	questions: ReadonlyMap<string, Question>,
	answers: readonly CheckAnswer[],
): string[] =>
	answers
		.filter((answer) => {
			const question = questions.get(answer.questionId);
			if (!question || !Object.keys(answer.answersIds).length) return false;
			return !getAnswerSchema(question).safeParse(answer.answersIds).success;
		})
		.map((answer) => answer.questionId);

export class InvalidAnswersError extends Error {
	constructor(public readonly questionIds: string[]) {
		super(`Answers have invalid values: ${questionIds.join(", ")}`);
	}
}

export const assertValidAnswers = (questions: ReadonlyMap<string, Question>, answers: readonly CheckAnswer[]): void => {
	const invalid = findInvalidAnswers(questions, answers);
	if (invalid.length) throw new InvalidAnswersError(invalid);
};
