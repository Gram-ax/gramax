import type { QuizStoredQuestion } from "../types/QuizComponentTypes";
import { dailySeries, dayKey } from "./series";
import { chosenIds } from "./surveyFilters";
import type { FormAnswer } from "./types";

export type LineGroup =
	| { key: string; kind: "option"; title: string; optionIds: string[] }
	| { key: string; kind: "other"; hidden: number; optionIds: string[] }
	| { key: string; kind: "none"; optionIds: string[]; skippable: boolean };

export const MAX_LINE_OPTIONS = 6;
const SHOWN_WHEN_CROWDED = 5;

export const OTHER_KEY = "other";
export const NONE_KEY = "none";

const countOf = (answers: FormAnswer[], questionId: string, optionId: string) =>
	answers.filter((answer) => chosenIds(answer, questionId).includes(optionId)).length;

export const lineGroups = (question: QuizStoredQuestion, answers: FormAnswer[]): LineGroup[] => {
	const options = question.answers.map((option, index) => ({
		option,
		index,
		count: countOf(answers, question.id, option.id),
	}));
	const crowded = options.length > MAX_LINE_OPTIONS;
	const shown = crowded
		? [...options]
				.sort((a, b) => b.count - a.count)
				.slice(0, SHOWN_WHEN_CROWDED)
				.sort((a, b) => a.index - b.index)
		: options;
	const hidden = options.filter((item) => !shown.includes(item));
	const groups: LineGroup[] = shown.map(({ option }) => ({
		key: option.id,
		kind: "option",
		title: option.title,
		optionIds: [option.id],
	}));
	if (hidden.length)
		groups.push({
			key: OTHER_KEY,
			kind: "other",
			hidden: hidden.length,
			optionIds: hidden.map((item) => item.option.id),
		});
	const canSkip = Boolean(question.showIf?.length) || !question.required;
	if (canSkip)
		groups.push({ key: NONE_KEY, kind: "none", optionIds: [], skippable: Boolean(question.showIf?.length) });
	return groups;
};

export const inGroup = (answer: FormAnswer, questionId: string, group: LineGroup): boolean => {
	const chosen = chosenIds(answer, questionId);
	if (group.kind === "none") return chosen.length === 0;
	return chosen.some((id) => group.optionIds.includes(id));
};

export const defaultLineQuestion = (choiceQuestions: QuizStoredQuestion[]): QuizStoredQuestion | null =>
	choiceQuestions.find((q) => !q.showIf?.length && q.answers.length >= 2 && q.answers.length <= MAX_LINE_OPTIONS) ??
	null;

export const groupedDailySeries = (
	answers: FormAnswer[],
	range: { from: Date; to: Date },
	questionId: string,
	groups: LineGroup[],
): { day: string; values: Record<string, number> }[] => {
	const points = dailySeries([], range).map((point) => ({
		day: point.day,
		values: Object.fromEntries(groups.map((group) => [group.key, 0])),
	}));
	const byDay = new Map(points.map((point) => [point.day, point]));
	for (const answer of answers) {
		const point = byDay.get(dayKey(answer.createdAt));
		if (!point) continue;
		for (const group of groups) if (inGroup(answer, questionId, group)) point.values[group.key]++;
	}
	return points;
};
