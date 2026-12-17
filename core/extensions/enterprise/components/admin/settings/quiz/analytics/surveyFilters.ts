import { isEmptyAnswerValue } from "@ext/quiz/logic/isEmptyAnswerValue";
import { getVisibility, isAnswerable, toConditionalQuestions } from "@ext/quiz/logic/visibility";
import type { QuizStoredQuestion } from "../types/QuizComponentTypes";
import { indexStoredQuestions } from "./scoring";
import type { FormAnswer, FormData, FormVersion } from "./types";

export type ChoiceFilter = Map<string, Set<string>>;

const valuesByQuestion = new WeakMap<FormAnswer, Map<string, Record<string, unknown>>>();

export const valuesOf = (answer: FormAnswer, questionId: string): Record<string, unknown> => {
	let byQuestion = valuesByQuestion.get(answer);
	if (!byQuestion) {
		byQuestion = new Map();
		for (const item of answer.answers)
			if (!byQuestion.has(item.questionId)) byQuestion.set(item.questionId, item.answersIds);
		valuesByQuestion.set(answer, byQuestion);
	}
	return byQuestion.get(questionId) ?? {};
};

const isUserList = (value: unknown): value is { email: string }[] =>
	Array.isArray(value) && value.length > 0 && value.every((item) => typeof item?.email === "string");

export const chosenIds = (answer: FormAnswer, questionId: string): string[] =>
	Object.entries(valuesOf(answer, questionId))
		.filter(([, value]) => !isEmptyAnswerValue(value))
		.flatMap(([id, value]) => (isUserList(value) ? value.map((user) => user.email) : [id]));

const RANGE_PREFIX = "range:";

const OPEN_END = "<";

export const rangeToken = (from: string | number, to: string | number, openEnd = false): string =>
	`${RANGE_PREFIX}${from}|${to}${openEnd ? `|${OPEN_END}` : ""}`;

export const parseRangeToken = (token: string): { from: string; to: string; openEnd?: true } | null => {
	if (!token.startsWith(RANGE_PREFIX)) return null;
	const [from, to, end] = token.slice(RANGE_PREFIX.length).split("|");
	if (to === undefined) return null;
	return end === OPEN_END ? { from, to, openEnd: true } : { from, to };
};

const valueInRange = (value: unknown, from: string, to: string, openEnd?: true): boolean => {
	if (typeof value === "number") return value >= Number(from) && (openEnd ? value < Number(to) : value <= Number(to));
	if (typeof value !== "string") return false;
	const [start, end = start] = value.split("/");
	return start <= to && end >= from;
};

const matchesAllowed = (answer: FormAnswer, questionId: string, allowed: Set<string>): boolean => {
	const ranges = [...allowed].flatMap((token) => parseRangeToken(token) ?? []);
	if (ranges.length) {
		const values = Object.values(valuesOf(answer, questionId));
		if (values.some((value) => ranges.some((range) => valueInRange(value, range.from, range.to, range.openEnd))))
			return true;
	}
	return chosenIds(answer, questionId).some((id) => allowed.has(id));
};

export const matchesFilter = (answer: FormAnswer, filter: ChoiceFilter, exceptQuestionId?: string): boolean => {
	for (const [questionId, allowed] of filter) {
		if (questionId === exceptQuestionId || !allowed.size) continue;
		if (!matchesAllowed(answer, questionId, allowed)) return false;
	}
	return true;
};

export const dashboardQuestions = (data: FormData): QuizStoredQuestion[] => data.latest.questions;

const conditionalCache = new WeakMap<QuizStoredQuestion[], ReturnType<typeof toConditionalQuestions>>();

const conditionalOf = (version: FormVersion) => {
	const cached = conditionalCache.get(version.questions);
	if (cached) return cached;
	const built = toConditionalQuestions(indexStoredQuestions(version.questions).values());
	conditionalCache.set(version.questions, built);
	return built;
};

const visibilityCache = new WeakMap<FormAnswer, ReturnType<typeof getVisibility>>();

const visibilityOf = (data: FormData, answer: FormAnswer) => {
	const cached = visibilityCache.get(answer);
	if (cached) return cached;
	const selected = Object.fromEntries(answer.answers.map((item) => [item.questionId, item.answersIds]));
	const visibility = getVisibility(conditionalOf(data.versions[answer.version]), selected);
	visibilityCache.set(answer, visibility);
	return visibility;
};

export const seenBy = (data: FormData, questionId: string, answers: FormAnswer[]): FormAnswer[] => {
	const hasQuestion = data.versions.map((version) => version.questions.some((q) => q.id === questionId));
	return answers.filter(
		(answer) => hasQuestion[answer.version] && isAnswerable(visibilityOf(data, answer), questionId),
	);
};
