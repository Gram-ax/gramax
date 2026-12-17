import { CHOOSERS } from "./attempts";
import { dailySeries, dayKey } from "./series";
import type { AttemptMode, FormAnswer, ScoredAnswer } from "./types";

type PassCumulativePoint = { day: string; took: number; passed: number };

export const cumulativePassSeries = (
	scored: ScoredAnswer[],
	days: string[],
	mode: AttemptMode,
): PassCumulativePoint[] => {
	const ordered = [...scored].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id - b.id);
	const scoreOf = (answer: FormAnswer) => answer.score ?? 0;
	const beats = mode === "all" ? null : CHOOSERS[mode];
	const chosen = new Map<string, ScoredAnswer>();
	let took = 0;
	let passed = 0;
	const add = (answer: ScoredAnswer, sign: 1 | -1) => {
		if (answer.passed === null) return;
		took += sign;
		if (answer.passed) passed += sign;
	};
	let cursor = 0;
	return days.map((day) => {
		while (cursor < ordered.length && dayKey(ordered[cursor].createdAt) <= day) {
			const answer = ordered[cursor++];
			if (!beats) {
				add(answer, 1);
				continue;
			}
			const current = chosen.get(answer.userMail);
			if (current && !beats(answer, current, scoreOf)) continue;
			if (current) add(current, -1);
			chosen.set(answer.userMail, answer);
			add(answer, 1);
		}
		return { day, took, passed };
	});
};

type PassDailyPoint = { date: string; passed: number; failed: number };

export const dailyPassSeries = (units: ScoredAnswer[], range: { from: Date; to: Date }): PassDailyPoint[] =>
	dailySeries(
		units.filter((answer) => answer.passed !== null),
		range,
		(answer) => (answer.passed ? "passed" : "failed"),
	).map((point) => ({ date: point.day, passed: point.values.passed ?? 0, failed: point.values.failed ?? 0 }));
