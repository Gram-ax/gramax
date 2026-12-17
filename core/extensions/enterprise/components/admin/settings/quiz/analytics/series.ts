import type { FormAnswer, ScoredAnswer } from "./types";

type Range = { from: Date; to: Date };

const WEEK_DAYS = 7;
const UNGROUPED = "all";

export const pad = (n: number) => String(n).padStart(2, "0");

export const dayKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

export const addDays = (date: Date, days: number) =>
	new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

const daysOf = (range: Range): Date[] => {
	const last = startOfDay(range.to).getTime();
	const days: Date[] = [];
	for (let day = startOfDay(range.from); day.getTime() <= last; day = addDays(day, 1)) days.push(day);
	return days;
};

export const dailySeries = <T extends FormAnswer>(
	answers: T[],
	range: Range,
	groupOf?: (a: T) => string,
): { day: string; values: Record<string, number> }[] => {
	const days = daysOf(range);
	const keys = days.map(dayKey);
	const inRange = new Set(keys);
	const counts = new Map<string, Map<string, number>>(keys.map((key) => [key, new Map()]));
	const groups = new Set<string>(groupOf ? [] : [UNGROUPED]);

	for (const answer of answers) {
		const key = dayKey(answer.createdAt);
		if (!inRange.has(key)) continue;
		const group = groupOf ? groupOf(answer) : UNGROUPED;
		groups.add(group);
		const dayCounts = counts.get(key);
		dayCounts.set(group, (dayCounts.get(group) ?? 0) + 1);
	}

	return keys.map((day) => ({
		day,
		values: Object.fromEntries([...groups].map((group) => [group, counts.get(day).get(group) ?? 0])),
	}));
};

export const weeklyTable = (
	scored: ScoredAnswer[],
	range: Range,
): {
	from: string;
	to: string;
	attempts: number;
	participants: number;
	passRate: number | null;
	avg: number | null;
}[] => {
	const days = daysOf(range);
	const rows = [];
	for (let i = 0; i < days.length; i += WEEK_DAYS) {
		const block = days.slice(i, i + WEEK_DAYS);
		const keys = new Set(block.map(dayKey));
		const inBlock = scored.filter((a) => keys.has(dayKey(a.createdAt)));
		const ratios = inBlock.filter((a) => a.scoredTotal > 0).map((a) => a.score / a.scoredTotal);
		const withResult = inBlock.filter((a) => a.passed !== null);
		rows.push({
			from: dayKey(block[0]),
			to: dayKey(block[block.length - 1]),
			attempts: inBlock.length,
			participants: new Set(inBlock.map((a) => a.userMail)).size,
			passRate: withResult.length ? withResult.filter((a) => a.passed).length / withResult.length : null,
			avg: ratios.length ? ratios.reduce((sum, r) => sum + r, 0) / ratios.length : null,
		});
	}
	return rows;
};

export type ScoreBucket = { score: number; passed: number; failed: number; neutral: number };

export const scoreHistogram = (scored: ScoredAnswer[], maxScore: number): ScoreBucket[] => {
	const buckets = Array.from({ length: maxScore + 1 }, (_, score) => ({ score, passed: 0, failed: 0, neutral: 0 }));
	for (const answer of scored) {
		const bucket = buckets[answer.score];
		if (!bucket) continue;
		if (answer.passed === null) bucket.neutral++;
		else if (answer.passed) bucket.passed++;
		else bucket.failed++;
	}
	return buckets;
};

export const weekBlocks = (range: Range): { from: string; to: string }[] => {
	const days = daysOf(range);
	const blocks: { from: string; to: string }[] = [];
	for (let i = 0; i < days.length; i += WEEK_DAYS) {
		const block = days.slice(i, i + WEEK_DAYS);
		blocks.push({ from: dayKey(block[0]), to: dayKey(block[block.length - 1]) });
	}
	return blocks;
};

export const cumulative = (values: readonly number[]): number[] => {
	let total = 0;
	return values.map((value) => (total += value));
};
