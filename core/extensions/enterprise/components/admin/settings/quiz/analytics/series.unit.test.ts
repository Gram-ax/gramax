import { dailySeries, scoreHistogram, weeklyTable } from "./series";
import type { FormAnswer, ScoredAnswer } from "./types";

const answer = (id: number, userMail: string, createdAt: Date): FormAnswer => ({
	id,
	userMail,
	createdAt,
	startedAt: null,
	timedOut: false,
	version: 0,
	attemptNo: 1,
	attemptsOf: 1,
	score: null,
	successful: null,
	threshold: null,
	answers: [],
});

const scored = (
	id: number,
	userMail: string,
	createdAt: Date,
	score: number,
	total: number,
	passed: boolean | null,
): ScoredAnswer => ({
	...answer(id, userMail, createdAt),
	score,
	scored: total,
	scoredTotal: total,
	ok: {},
	passed,
});

const range = { from: new Date(2026, 9, 1), to: new Date(2026, 9, 7, 23, 59) };

describe("dailySeries", () => {
	it("gives one point per day of the inclusive range with zeros", () => {
		const series = dailySeries([answer(1, "a", new Date(2026, 9, 3, 14))], range);
		expect(series).toHaveLength(7);
		expect(series[0]).toEqual({ day: "2026-10-01", values: { all: 0 } });
		expect(series[2]).toEqual({ day: "2026-10-03", values: { all: 1 } });
		expect(series[6].day).toBe("2026-10-07");
	});

	it("ignores answers outside the range", () => {
		const series = dailySeries(
			[answer(1, "a", new Date(2026, 8, 30, 23)), answer(2, "a", new Date(2026, 9, 8, 1))],
			range,
		);
		expect(series.every((p) => p.values.all === 0)).toBe(true);
	});

	it("groups answers and keeps every group key on every day", () => {
		const list = [
			answer(1, "a", new Date(2026, 9, 1, 9)),
			answer(2, "b", new Date(2026, 9, 2, 9)),
			answer(3, "a", new Date(2026, 9, 2, 10)),
		];
		const series = dailySeries(list, range, (a) => a.userMail);
		expect(series[0].values).toEqual({ a: 1, b: 0 });
		expect(series[1].values).toEqual({ a: 1, b: 1 });
		expect(series[5].values).toEqual({ a: 0, b: 0 });
	});
});

describe("weeklyTable", () => {
	const longRange = { from: new Date(2026, 9, 1), to: new Date(2026, 9, 10, 12) };

	it("splits the range into 7-day blocks with the last one clipped", () => {
		const rows = weeklyTable([], longRange);
		expect(rows.map((r) => [r.from, r.to])).toEqual([
			["2026-10-01", "2026-10-07"],
			["2026-10-08", "2026-10-10"],
		]);
	});

	it("gives null rates for a week without attempts", () => {
		expect(weeklyTable([], longRange)[0]).toEqual({
			from: "2026-10-01",
			to: "2026-10-07",
			attempts: 0,
			participants: 0,
			passRate: null,
			avg: null,
		});
	});

	it("aggregates attempts, participants, pass rate and average", () => {
		const list = [
			scored(1, "a", new Date(2026, 9, 2), 5, 10, true),
			scored(2, "a", new Date(2026, 9, 3), 10, 10, true),
			scored(3, "b", new Date(2026, 9, 7, 23), 0, 10, false),
			scored(4, "c", new Date(2026, 9, 9), 4, 4, true),
			scored(5, "d", new Date(2026, 9, 9), 0, 0, false),
		];
		const [first, second] = weeklyTable(list, longRange);
		expect(first).toMatchObject({ attempts: 3, participants: 2 });
		expect(first.passRate).toBeCloseTo(2 / 3);
		expect(first.avg).toBeCloseTo(0.5);
		expect(second).toMatchObject({ attempts: 2, participants: 2, passRate: 0.5, avg: 1 });
	});
});

describe("scoreHistogram", () => {
	it("covers every integer from 0 to maxScore", () => {
		const list = [
			scored(1, "a", new Date(2026, 9, 1), 2, 3, true),
			scored(2, "b", new Date(2026, 9, 1), 2, 3, false),
			scored(3, "c", new Date(2026, 9, 1), 0, 3, false),
		];
		const hist = scoreHistogram(list, 3);
		expect(hist.map((b) => b.score)).toEqual([0, 1, 2, 3]);
		expect(hist[0]).toEqual({ score: 0, passed: 0, failed: 1, neutral: 0 });
		expect(hist[2]).toEqual({ score: 2, passed: 1, failed: 1, neutral: 0 });
		expect(hist[3]).toEqual({ score: 3, passed: 0, failed: 0, neutral: 0 });
	});
});
