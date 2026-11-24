// GES has its own copy in services/core/Logic/Quiz/scoreStructured.ts — keep both in sync.
const EPSILON = 1e-9;

interface ScoredAnswer {
	id: string;
	type?: string;
	correctPosition?: number;
	correctColumn?: string;
}

interface ScoredQuestion {
	id: string;
	multiple?: boolean;
	correctValue?: number;
	tolerance?: number;
	correctMax?: number;
	answers: Record<string, ScoredAnswer>;
}

interface StructuredResult {
	questionId: string;
	isCorrect: boolean | null;
	correctValue?: number;
	correctValues?: Record<string, number | string>;
}

type Scorer = (
	question: ScoredQuestion,
	answersIds: Record<string, unknown>,
	includeCorrect: boolean,
) => StructuredResult;

const notScored = (question: ScoredQuestion): StructuredResult => ({ questionId: question.id, isCorrect: null });

const firstNumber = (answersIds: Record<string, unknown>) =>
	Object.values(answersIds).find((value): value is number => typeof value === "number");

const scoreNumeric: Scorer = (question, answersIds, includeCorrect) => {
	if (question.correctValue == null) return notScored(question);
	const value = firstNumber(answersIds);
	return {
		questionId: question.id,
		isCorrect:
			value !== undefined && Math.abs(value - question.correctValue) <= (question.tolerance ?? 0) + EPSILON,
		correctValue: includeCorrect ? question.correctValue : undefined,
	};
};

const scoreRating: Scorer = (question, answersIds, includeCorrect) => {
	if (question.correctValue == null) return notScored(question);
	const value = firstNumber(answersIds);
	const upper = question.correctMax ?? question.correctValue;
	return {
		questionId: question.id,
		isCorrect: value !== undefined && value >= question.correctValue - EPSILON && value <= upper + EPSILON,
		correctValue: includeCorrect ? question.correctValue : undefined,
	};
};

const scoreRanking: Scorer = (question, answersIds, includeCorrect) => {
	const answers = Object.values(question.answers);
	const marked = answers.filter((answer) => answer.correctPosition != null);
	const positions = marked.map((answer) => answer.correctPosition);
	if (!marked.length || new Set(positions).size !== positions.length) return notScored(question);
	return {
		questionId: question.id,
		isCorrect: answers.every((answer) => answersIds[answer.id] === (answer.correctPosition ?? undefined)),
		correctValues: includeCorrect
			? Object.fromEntries(marked.map((answer) => [answer.id, answer.correctPosition]))
			: undefined,
	};
};

const sameColumns = (value: unknown, correct: string, multiple: boolean) => {
	if (!multiple) return value === correct;
	const expected = new Set(correct.split(",").filter(Boolean));
	return Array.isArray(value) && value.length === expected.size && value.every((column) => expected.has(column));
};

const scoreMatrix: Scorer = (question, answersIds, includeCorrect) => {
	const rows = Object.values(question.answers);
	if (!rows.length || rows.some((row) => !row.correctColumn)) return notScored(question);
	return {
		questionId: question.id,
		isCorrect: rows.every((row) => sameColumns(answersIds[row.id], row.correctColumn, !!question.multiple)),
		correctValues: includeCorrect ? Object.fromEntries(rows.map((row) => [row.id, row.correctColumn])) : undefined,
	};
};

export const STRUCTURED_SCORERS: Partial<Record<string, Scorer>> = {
	number: scoreNumeric,
	slider: scoreNumeric,
	scale: scoreNumeric,
	rating: scoreRating,
	ranking: scoreRanking,
	matrix: scoreMatrix,
};
