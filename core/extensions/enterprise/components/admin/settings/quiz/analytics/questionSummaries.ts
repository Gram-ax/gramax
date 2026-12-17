import type { QuizUser } from "@ext/markdown/elements/answer/types";
import { isEmptyAnswerValue } from "@ext/quiz/logic/isEmptyAnswerValue";
import { isIsoDate, parseIsoDateRange } from "@ext/quiz/logic/isoDate";
import { MATRIX_NOT_APPLICABLE, toColumnList } from "@ext/quiz/logic/matrixValues";
import type { QuizStoredQuestion } from "../types/QuizComponentTypes";
import { maxOf, minOf } from "./extent";
import { chosenIds, seenBy, valuesOf } from "./surveyFilters";
import type { FormAnswer, FormData } from "./types";

type Counted = { seen: number; answered: number };

export type QuestionSummary = Counted &
	(
		| { kind: "choice"; options: { answerId: string; count: number }[] }
		| { kind: "text"; items: { answerId: number; userMail: string; text: string; createdAt: Date }[] }
		| {
				kind: "date";
				byDay: { day: string; count: number }[];
				rangeDays?: { days: number; count: number }[];
				ranges?: { from: Date; to: Date }[];
		  }
		| { kind: "user"; top: { email: string; name: string; count: number }[]; people: number; mentions: number }
		| {
				kind: "numeric";
				bins: { from: number; to: number; count: number; openEnd?: true }[];
				mean: number | null;
				median: number | null;
				min: number | null;
				max: number | null;
		  }
		| {
				kind: "scale";
				values: { value: number; count: number }[];
				mean: number | null;
				median: number | null;
				min: number | null;
				max: number | null;
		  }
		| { kind: "ranking"; items: { answerId: string; avgPlace: number }[] }
		| { kind: "matrix"; rows: { rowId: string; cells: { columnId: string; count: number }[] }[] }
	);

export type SummaryOf<K extends QuestionSummary["kind"]> = Extract<QuestionSummary, { kind: K }>;

const MAX_BINS = 10;
const DAY_MS = 86_400_000;

const mean = (values: number[]): number | null =>
	values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;

const median = (values: number[]): number | null => {
	if (!values.length) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const countBy = <T>(items: T[]): Map<T, number> => {
	const counts = new Map<T, number>();
	for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1);
	return counts;
};

const numbersOf = (answers: FormAnswer[], questionId: string): number[] =>
	answers.flatMap((answer) =>
		Object.values(valuesOf(answer, questionId)).filter((value): value is number => typeof value === "number"),
	);

export const hasValue = (answer: FormAnswer, questionId: string) =>
	Object.values(valuesOf(answer, questionId)).some(
		(value) => !isEmptyAnswerValue(value) && !(typeof value === "string" && value.trim() === ""),
	);

const binIntegers = (values: number[], low: number, high: number) => {
	const span = high - low + 1;
	const width = Math.ceil(span / Math.min(MAX_BINS, span, Math.ceil(Math.log2(values.length) + 1)));
	const bins = Array.from({ length: Math.ceil(span / width) }, (_, i) => ({
		from: low + i * width,
		to: Math.min(high, low + (i + 1) * width - 1),
		count: 0,
	}));
	for (const value of values) bins[Math.floor((value - low) / width)].count++;
	return bins;
};

const binNumbers = (values: number[]) => {
	if (!values.length) return [];
	const low = minOf(values);
	const high = maxOf(values);
	if (low === high) return [{ from: low, to: high, count: values.length }];
	if (values.every(Number.isInteger)) return binIntegers(values, low, high);
	const count = Math.min(MAX_BINS, Math.ceil(Math.log2(values.length) + 1));
	const width = (high - low) / count;
	const bins = Array.from({ length: count }, (_, i) => ({
		from: low + i * width,
		to: i === count - 1 ? high : low + (i + 1) * width,
		count: 0,
		...(i < count - 1 && { openEnd: true as const }),
	}));
	for (const value of values) bins[Math.min(count - 1, Math.floor((value - low) / width))].count++;
	return bins;
};

const summarizeDate = (answers: FormAnswer[], questionId: string) => {
	const days: string[] = [];
	const lengths: number[] = [];
	const ranges: { from: Date; to: Date }[] = [];
	for (const answer of answers) {
		for (const value of Object.values(valuesOf(answer, questionId))) {
			if (isIsoDate(value)) days.push(value);
			const range = parseIsoDateRange(value);
			if (range) ranges.push(range);
			if (range) lengths.push(Math.round((range.to.getTime() - range.from.getTime()) / DAY_MS) + 1);
		}
	}
	const byDay = [...countBy(days)].map(([day, count]) => ({ day, count })).sort((a, b) => a.day.localeCompare(b.day));
	const rangeDays = [...countBy(lengths)]
		.map(([length, count]) => ({ days: length, count }))
		.sort((a, b) => a.days - b.days);
	return rangeDays.length ? { byDay, rangeDays, ranges } : { byDay };
};

const summarizeRanking = (answers: FormAnswer[], question: QuizStoredQuestion) =>
	question.answers
		.map((option) => ({
			answerId: option.id,
			places: answers
				.map((answer) => valuesOf(answer, question.id)[option.id])
				.filter((place): place is number => typeof place === "number"),
		}))
		.filter(({ places }) => places.length)
		.map(({ answerId, places }) => ({ answerId, avgPlace: mean(places) as number }))
		.sort((a, b) => a.avgPlace - b.avgPlace);

const summarizeMatrix = (answers: FormAnswer[], question: QuizStoredQuestion) => {
	const columnIds = (question.columns ?? []).map((column) => column.id);
	if (question.notApplicable) columnIds.push(MATRIX_NOT_APPLICABLE);
	return question.answers.map((row) => {
		const picked = countBy(answers.flatMap((answer) => toColumnList(valuesOf(answer, question.id)[row.id])));
		return { rowId: row.id, cells: columnIds.map((columnId) => ({ columnId, count: picked.get(columnId) ?? 0 })) };
	});
};

const summarizeBody = (question: QuizStoredQuestion, answers: FormAnswer[]) => {
	const { id } = question;
	switch (question.type) {
		case "text":
			return {
				kind: "text" as const,
				items: answers.flatMap((answer) =>
					Object.values(valuesOf(answer, id))
						.filter((value): value is string => typeof value === "string" && value.trim() !== "")
						.map((text) => ({
							answerId: answer.id,
							userMail: answer.userMail,
							text,
							createdAt: answer.createdAt,
						})),
				),
			};
		case "date":
			return { kind: "date" as const, ...summarizeDate(answers, id) };
		case "user": {
			const people = answers.flatMap((answer) =>
				Object.values(valuesOf(answer, id)).flatMap((value) =>
					Array.isArray(value) ? (value as QuizUser[]) : [],
				),
			);
			const names = new Map(people.map((user) => [user.email, user.name]));
			const top = [...countBy(people.map((user) => user.email))]
				.map(([email, count]) => ({ email, name: names.get(email) || email, count }))
				.sort((a, b) => b.count - a.count || a.email.localeCompare(b.email));
			return { kind: "user" as const, top, people: top.length, mentions: people.length };
		}
		case "number":
		case "slider": {
			const values = numbersOf(answers, id);
			return {
				kind: "numeric" as const,
				bins: binNumbers(values),
				mean: mean(values),
				median: median(values),
				min: values.length ? minOf(values) : null,
				max: values.length ? maxOf(values) : null,
			};
		}
		case "scale":
		case "rating": {
			const values = numbersOf(answers, id);
			const counted = [...countBy(values)]
				.map(([value, count]) => ({ value, count }))
				.sort((a, b) => a.value - b.value);
			return {
				kind: "scale" as const,
				values: counted,
				mean: mean(values),
				median: median(values),
				min: values.length ? minOf(values) : null,
				max: values.length ? maxOf(values) : null,
			};
		}
		case "ranking":
			return { kind: "ranking" as const, items: summarizeRanking(answers, question) };
		case "matrix":
			return { kind: "matrix" as const, rows: summarizeMatrix(answers, question) };
		default: {
			const picked = countBy(answers.flatMap((answer) => chosenIds(answer, id)));
			return {
				kind: "choice" as const,
				options: question.answers.map((option) => ({ answerId: option.id, count: picked.get(option.id) ?? 0 })),
			};
		}
	}
};

export const summarizeQuestion = (data: FormData, questionId: string, answers: FormAnswer[]): QuestionSummary => {
	const question = data.latest.questions.find((item) => item.id === questionId);
	if (!question) throw new Error(`Question ${questionId} is not in the latest version`);
	const seen = seenBy(data, questionId, answers);
	return {
		...summarizeBody(question, seen),
		seen: seen.length,
		answered: seen.filter((answer) => hasValue(answer, questionId)).length,
	};
};
