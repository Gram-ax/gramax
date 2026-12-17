import { maxOf, minOf } from "./extent";
import { median } from "./testKpis";

const DAY_MS = 86_400_000;
const WEEKLY_ABOVE_DAYS = 45;
const WEEK_DAYS = 7;
const MAX_BINS = 520;

export type DateBin = { from: Date; count: number };

type DateDistribution = {
	bins: DateBin[];
	weekly: boolean;
	step: number;
	earliest: Date;
	latest: Date;
	median: Date | null;
	typicalLength: number | null;
};

type Period = { from: Date; to: Date };

type DayCount = { day: string; count: number };

type WeightedPeriod = Period & { weight: number };

const weightedMedianStart = (periods: WeightedPeriod[]): Date => {
	const sorted = periods
		.map((period) => ({ start: startOfDay(period.from).getTime(), weight: period.weight }))
		.sort((a, b) => a.start - b.start);
	let remaining = Math.floor(sorted.reduce((sum, item) => sum + item.weight, 0) / 2);
	for (const item of sorted) {
		if (remaining < item.weight) return new Date(item.start);
		remaining -= item.weight;
	}
	return new Date(sorted[sorted.length - 1].start);
};

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

const dayIndex = (from: Date, date: Date) => Math.round((startOfDay(date).getTime() - from.getTime()) / DAY_MS);

const parse = (day: string): Date => {
	const [year, month, date] = day.split("-").map(Number);
	return new Date(year, month - 1, date);
};

export const dateDistribution = (days: DayCount[], ranges: Period[] = []): DateDistribution | null => {
	const periods: WeightedPeriod[] = [
		...ranges.map((period) => ({ ...period, weight: 1 })),
		...days.map(({ day, count }) => {
			const date = parse(day);
			return { from: date, to: date, weight: count };
		}),
	];
	if (!periods.length) return null;
	const earliest = startOfDay(new Date(minOf(periods.map((period) => period.from.getTime()))));
	const latest = startOfDay(new Date(maxOf(periods.map((period) => period.to.getTime()))));
	const total = dayIndex(earliest, latest) + 1;
	const weekly = total > WEEKLY_ABOVE_DAYS;
	const step = weekly ? Math.max(WEEK_DAYS, Math.ceil(total / MAX_BINS)) : 1;
	const bins: DateBin[] = Array.from({ length: Math.ceil(total / step) }, (_, i) => ({
		from: new Date(earliest.getFullYear(), earliest.getMonth(), earliest.getDate() + i * step),
		count: 0,
	}));
	for (const period of periods) {
		const first = dayIndex(earliest, period.from);
		const last = dayIndex(earliest, period.to);
		for (let bin = Math.floor(first / step); bin <= Math.floor(last / step); bin++) {
			const covered = Math.min(last, (bin + 1) * step - 1) - Math.max(first, bin * step) + 1;
			bins[bin].count += covered * period.weight;
		}
	}
	const lengths = ranges.map((period) => dayIndex(period.from, period.to) + 1);
	return {
		bins,
		weekly,
		step,
		earliest,
		latest,
		median: ranges.length ? null : weightedMedianStart(periods),
		typicalLength: lengths.length ? median(lengths) : null,
	};
};
