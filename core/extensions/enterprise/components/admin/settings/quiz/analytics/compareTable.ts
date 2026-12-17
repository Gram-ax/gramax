import type { QuizStoredQuestion } from "../types/QuizComponentTypes";
import { inGroup, type LineGroup } from "./lineGroups";
import { dayKey } from "./series";
import { chosenIds } from "./surveyFilters";
import type { FormAnswer } from "./types";

export const MAX_COMPARE_COLUMNS = 6;

export type CompareColumn = { id: string; title: string };
export type CompareCell = { share: number; count: number; of: number } | null;
export type CompareRow = { key: string; answers: number; share: number; cells: CompareCell[] };

export type CompareTable = { columns: CompareColumn[]; rows: CompareRow[]; total: CompareRow };

export const defaultCompareQuestion = (candidates: QuizStoredQuestion[]): QuizStoredQuestion | null =>
	candidates.find((q) => !q.showIf?.length && q.answers.length <= MAX_COMPARE_COLUMNS) ?? candidates[0] ?? null;

const cellsOf = (set: FormAnswer[], question: QuizStoredQuestion, columns: CompareColumn[]): CompareCell[] => {
	const saw = set.filter((answer) => chosenIds(answer, question.id).length > 0);
	return columns.map((column) => {
		if (!saw.length) return null;
		const count = saw.filter((answer) => chosenIds(answer, question.id).includes(column.id)).length;
		return { share: count / saw.length, count, of: saw.length };
	});
};

const columnsOf = (answers: FormAnswer[], question: QuizStoredQuestion): CompareColumn[] => {
	const counts = question.answers.map((option) => ({
		id: option.id,
		title: option.title,
		n: answers.filter((answer) => chosenIds(answer, question.id).includes(option.id)).length,
	}));
	return (
		counts.length > MAX_COMPARE_COLUMNS
			? [...counts].sort((a, b) => b.n - a.n).slice(0, MAX_COMPARE_COLUMNS)
			: counts
	).map(({ id, title }) => ({ id, title }));
};

const buildTable = (
	answers: FormAnswer[],
	rowSets: { key: string; set: FormAnswer[] }[],
	columnQuestion: QuizStoredQuestion,
): CompareTable => {
	const columns = columnsOf(answers, columnQuestion);
	const base = Math.max(1, answers.length);
	return {
		columns,
		rows: rowSets.map(({ key, set }) => ({
			key,
			answers: set.length,
			share: set.length / base,
			cells: cellsOf(set, columnQuestion, columns),
		})),
		total: { key: "total", answers: answers.length, share: 1, cells: cellsOf(answers, columnQuestion, columns) },
	};
};

export const compareTable = (
	answers: FormAnswer[],
	lineQuestionId: string,
	groups: LineGroup[],
	columnQuestion: QuizStoredQuestion,
): CompareTable =>
	buildTable(
		answers,
		groups.map((group) => ({
			key: group.key,
			set: answers.filter((answer) => inGroup(answer, lineQuestionId, group)),
		})),
		columnQuestion,
	);

export const compareWeeksTable = (
	answers: FormAnswer[],
	weeks: { from: string; to: string }[],
	columnQuestion: QuizStoredQuestion,
): CompareTable => {
	const rowSets = weeks
		.map((week) => ({
			key: `${week.from}..${week.to}`,
			set: answers.filter((answer) => {
				const day = dayKey(answer.createdAt);
				return day >= week.from && day <= week.to;
			}),
		}))
		.filter(({ set }) => set.length > 0);
	return buildTable(answers, rowSets, columnQuestion);
};
