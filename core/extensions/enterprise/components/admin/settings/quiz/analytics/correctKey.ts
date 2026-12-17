import type { QuizStoredQuestion } from "../types/QuizComponentTypes";
import { valuesOf } from "./surveyFilters";
import type { FormAnswer } from "./types";

export type CorrectRange = { from: number; to: number; value: number; tolerance: number };

const NUMERIC_TYPES = new Set<QuizStoredQuestion["type"]>(["number", "slider", "scale"]);

export const correctRange = (question: QuizStoredQuestion): CorrectRange | null => {
	const { correctValue } = question;
	if (correctValue === undefined || correctValue === null) return null;
	if (question.type === "rating")
		return { from: correctValue, to: question.correctMax ?? correctValue, value: correctValue, tolerance: 0 };
	if (!NUMERIC_TYPES.has(question.type)) return null;
	const tolerance = question.tolerance ?? 0;
	return { from: correctValue - tolerance, to: correctValue + tolerance, value: correctValue, tolerance };
};

export type RankingCorrectness = {
	correctPlaces: Map<string, number>;
	exactShare: number | null;
	placedRight: Map<string, number>;
};

export const rankingCorrectness = (answers: FormAnswer[], question: QuizStoredQuestion): RankingCorrectness | null => {
	const correctPlaces = new Map(
		question.answers.flatMap((option) =>
			option.correctPosition === undefined || option.correctPosition === null
				? []
				: [[option.id, option.correctPosition] as const],
		),
	);
	if (!correctPlaces.size) return null;
	const answered = answers.filter((answer) =>
		[...correctPlaces.keys()].some((id) => typeof valuesOf(answer, question.id)[id] === "number"),
	);
	if (!answered.length) return { correctPlaces, exactShare: null, placedRight: new Map() };
	const placedRight = new Map(
		[...correctPlaces].map(([id, place]) => [
			id,
			answered.filter((answer) => valuesOf(answer, question.id)[id] === place).length / answered.length,
		]),
	);
	const exact = answered.filter((answer) =>
		question.answers.every((option) => valuesOf(answer, question.id)[option.id] === option.correctPosition),
	).length;
	return { correctPlaces, exactShare: exact / answered.length, placedRight };
};

export const matrixCorrectColumns = (question: QuizStoredQuestion): Map<string, Set<string>> =>
	new Map(
		question.answers.flatMap((row) =>
			row.correctColumn ? [[row.id, new Set(row.correctColumn.split(",").filter(Boolean))] as const] : [],
		),
	);

export const formatCorrectRange = (range: CorrectRange, format: (value: number) => string): string => {
	if (range.tolerance > 0) return `${format(range.value)} ± ${format(range.tolerance)}`;
	return range.from === range.to ? format(range.from) : `${format(range.from)}–${format(range.to)}`;
};
