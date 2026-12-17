import { attemptDuration } from "./attemptDuration";
import type { ItemStat } from "./itemStats";
import type { ScoredAnswer } from "./types";

export type TestKpis = {
	participants: number;
	attempts: number;
	attemptsTotal: number;
	retakers: number;
	passRate: number | null;
	passed: number;
	withResult: number;
	firstAttemptPassRate: number | null;
	avgScore: number | null;
	avgCorrect: number | null;
	medianCorrect: number | null;
	medianDuration: number | null;
	flagged: number;
	checkedQuestions: number;
	keyQuestionNumber: number | null;
	worst: { number: number; p: number } | null;
};

export type NumberedStat = { number: number; stat: ItemStat };

const mean = (values: number[]) =>
	values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;

export const median = (values: number[]): number | null => {
	if (!values.length) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const firstAttemptPassRate = (all: ScoredAnswer[]): number | null => {
	const withResult = all.filter((answer) => answer.attemptNo === 1 && answer.passed !== null);
	return withResult.length ? withResult.filter((answer) => answer.passed).length / withResult.length : null;
};

export const MIN_FLAGGED_PARTICIPANTS = 20;

export const testKpis = (units: ScoredAnswer[], all: ScoredAnswer[], stats: NumberedStat[]): TestKpis => {
	const ratios = units.filter((answer) => answer.scoredTotal > 0).map((answer) => answer.score / answer.scoredTotal);
	const withResult = units.filter((answer) => answer.passed !== null);
	const retakers = new Set(all.filter((answer) => answer.attemptsOf > 1).map((answer) => answer.userMail));
	const flagged = stats.filter(({ stat }) => stat.flags.length);
	const key = flagged.find(({ stat }) => stat.flags.includes("key"));
	const worst = stats
		.filter(({ stat }) => stat.n > 0)
		.reduce<NumberedStat | null>((best, item) => (!best || item.stat.p < best.stat.p ? item : best), null);
	const passed = withResult.filter((answer) => answer.passed).length;
	return {
		participants: new Set(units.map((answer) => answer.userMail)).size,
		attempts: units.length,
		attemptsTotal: all.length,
		retakers: retakers.size,
		passRate: withResult.length ? passed / withResult.length : null,
		passed,
		withResult: withResult.length,
		firstAttemptPassRate: firstAttemptPassRate(all),
		avgScore: mean(ratios),
		avgCorrect: mean(units.map((answer) => answer.score)),
		medianCorrect: median(units.map((answer) => answer.score)),
		medianDuration: median(
			units.flatMap((answer) => {
				const duration = attemptDuration(answer);
				return duration === null ? [] : [duration];
			}),
		),
		flagged: flagged.length,
		checkedQuestions: stats.length,
		keyQuestionNumber: key?.number ?? null,
		worst: worst ? { number: worst.number, p: worst.stat.p } : null,
	};
};
