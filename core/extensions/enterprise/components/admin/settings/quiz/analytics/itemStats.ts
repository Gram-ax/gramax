import type { CheckAnswer } from "@ext/markdown/elements/answer/types";
import type { QuizStoredQuestion } from "../types/QuizComponentTypes";
import { isScored } from "./scoring";
import type { ScoredAnswer } from "./types";

export type ItemFlag = "easy" | "hard" | "weak" | "key";

export type ItemOptionStat = { answerId: string; share: number; top: number; bottom: number };

export type ItemStat = {
	questionId: string;
	n: number;
	p: number;
	d: number;
	options: ItemOptionStat[];
	flags: ItemFlag[];
	likelyKey?: string;
};

export const MIN_ITEM_N = 20;
export const FEW_DATA_BELOW = 5;

const GROUP_SHARE = 0.27;
export const EASY_P = 0.9;
export const HARD_P = 0.3;
export const WEAK_D = 0.2;
const GOOD_D = 0.3;

type DiscriminationGrade = "good" | "medium" | "weak";

export const discriminationGrade = (d: number): DiscriminationGrade =>
	d >= GOOD_D ? "good" : d >= WEAK_D ? "medium" : "weak";

const CHOICE_TYPES = new Set<QuizStoredQuestion["type"]>(["one", "many", "select"]);

type Lookups = {
	totalOk: ReadonlyMap<ScoredAnswer, number>;
	chosen: ReadonlyMap<ScoredAnswer, ReadonlyMap<string, CheckAnswer["answersIds"]>>;
};

const buildLookups = (scored: ScoredAnswer[]): Lookups => ({
	totalOk: new Map(scored.map((answer) => [answer, Object.values(answer.ok).filter(Boolean).length])),
	chosen: new Map(
		scored.map((answer) => [answer, new Map(answer.answers.map((item) => [item.questionId, item.answersIds]))]),
	),
});

const restScore = (answer: ScoredAnswer, questionId: string, lookups: Lookups): number =>
	(lookups.totalOk.get(answer) ?? 0) - (answer.ok[questionId] ? 1 : 0);

const choseOption = (answer: ScoredAnswer, questionId: string, answerId: string, lookups: Lookups): boolean =>
	Boolean(lookups.chosen.get(answer)?.get(questionId)?.[answerId]);

type WeightedAnswer = { answer: ScoredAnswer; weight: number };

const pickGroup = (buckets: ScoredAnswer[][], groupSize: number): WeightedAnswer[] => {
	const group: WeightedAnswer[] = [];
	let remaining = groupSize;
	for (const bucket of buckets) {
		if (remaining <= 0) break;
		const weight = remaining >= bucket.length ? 1 : remaining / bucket.length;
		for (const answer of bucket) group.push({ answer, weight });
		remaining -= bucket.length;
	}
	return group;
};

const weightedShare = (group: WeightedAnswer[], predicate: (answer: ScoredAnswer) => boolean): number => {
	let matched = 0;
	let total = 0;
	for (const { answer, weight } of group) {
		total += weight;
		if (predicate(answer)) matched += weight;
	}
	return total > 0 ? matched / total : 0;
};

const findLikelyKey = (question: QuizStoredQuestion, options: ItemOptionStat[]): string | undefined => {
	const correct = new Set(question.answers.filter((answer) => answer.correct === true).map((answer) => answer.id));
	const bestCorrectTop = Math.max(0, ...options.filter((o) => correct.has(o.answerId)).map((o) => o.top));
	const suspect = options
		.filter((option) => !correct.has(option.answerId) && option.top > bestCorrectTop)
		.sort((a, b) => b.top - a.top)[0];
	return suspect?.answerId;
};

const emptyStat = (questionId: string): ItemStat => ({ questionId, n: 0, p: 0, d: 0, options: [], flags: [] });

const groupByRestScore = (takers: ScoredAnswer[], questionId: string, lookups: Lookups): ScoredAnswer[][] => {
	const byRest = new Map<number, ScoredAnswer[]>();
	for (const answer of takers) {
		const rest = restScore(answer, questionId, lookups);
		const bucket = byRest.get(rest);
		if (bucket) bucket.push(answer);
		else byRest.set(rest, [answer]);
	}
	return [...byRest.entries()].sort((a, b) => b[0] - a[0]).map(([, bucket]) => bucket);
};

const statOf = (
	question: QuizStoredQuestion,
	scored: ScoredAnswer[],
	lookups: Lookups,
	scoredCount: number,
): ItemStat => {
	const takers = scored.filter((answer) => answer.ok[question.id] !== undefined);
	const n = takers.length;
	if (!n) return emptyStat(question.id);

	const descBuckets = groupByRestScore(takers, question.id, lookups);
	const hasVariance = scoredCount > 1 && descBuckets.length > 1;
	const groupSize = Math.max(1, Math.round(n * GROUP_SHARE));
	const top = pickGroup(descBuckets, groupSize);
	const bottom = pickGroup([...descBuckets].reverse(), groupSize);

	const all = takers.map((answer) => ({ answer, weight: 1 }));
	const p = weightedShare(all, (answer) => Boolean(answer.ok[question.id]));
	const d = hasVariance
		? weightedShare(top, (answer) => Boolean(answer.ok[question.id])) -
			weightedShare(bottom, (answer) => Boolean(answer.ok[question.id]))
		: 0;
	const options = CHOICE_TYPES.has(question.type)
		? question.answers.map((answer) => ({
				answerId: answer.id,
				share: weightedShare(all, (item) => choseOption(item, question.id, answer.id, lookups)),
				top: weightedShare(top, (item) => choseOption(item, question.id, answer.id, lookups)),
				bottom: weightedShare(bottom, (item) => choseOption(item, question.id, answer.id, lookups)),
			}))
		: [];

	if (n < MIN_ITEM_N) return { questionId: question.id, n, p, d, options, flags: [] };

	const likelyKey = hasVariance ? findLikelyKey(question, options) : undefined;
	const extreme = p > EASY_P || p < HARD_P;
	const flags: ItemFlag[] = [];
	if (likelyKey) flags.push("key");
	if (p < HARD_P) flags.push("hard");
	if (p > EASY_P) flags.push("easy");
	if (hasVariance && !extreme && d < WEAK_D) flags.push("weak");
	return { questionId: question.id, n, p, d, options, flags, ...(likelyKey ? { likelyKey } : {}) };
};

export const itemStats = (scored: ScoredAnswer[], questions: QuizStoredQuestion[]): ItemStat[] => {
	const lookups = buildLookups(scored);
	const scoredQuestions = questions.filter(isScored);
	return scoredQuestions.map((question) => statOf(question, scored, lookups, scoredQuestions.length));
};
