import { getQuizFixture } from "@sb/quizAnalyticsFixtures";
import { compareTable, compareWeeksTable } from "./compareTable";
import { dateDistribution } from "./dateDistribution";
import { toFormData } from "./formData";
import { defaultLineQuestion, groupedDailySeries, lineGroups } from "./lineGroups";
import { cumulativePassSeries, dailyPassSeries } from "./passSeries";
import { cumulative, scoreHistogram, weekBlocks } from "./series";
import { chosenIds } from "./surveyFilters";
import { surveyKpis } from "./surveyKpis";
import { median, testKpis } from "./testKpis";
import type { FormAnswer, ScoredAnswer } from "./types";
import { versionMarkers } from "./versionMarkers";

const portal = toFormData(102, getQuizFixture("portal-feedback").dto);

const answer = (id: number, userMail: string, createdAt: Date, extra: Partial<ScoredAnswer> = {}): ScoredAnswer => ({
	id,
	userMail,
	createdAt,
	startedAt: null,
	timedOut: false,
	version: 0,
	attemptNo: 1,
	attemptsOf: 1,
	score: 0,
	successful: null,
	threshold: null,
	answers: [],
	scored: 10,
	scoredTotal: 10,
	ok: {},
	passed: false,
	...extra,
});

describe("cumulative", () => {
	it("sums running totals", () => {
		expect(cumulative([1, 0, 2, 3])).toEqual([1, 1, 3, 6]);
	});
});

describe("survey kpis", () => {
	const day = (d: number, h = 12) => new Date(2026, 9, d, h);
	const make = (id: number, mail: string, at: Date): FormAnswer => ({ ...answer(id, mail, at) });

	it("compares the last 7 days to the week before, counted from the last answer", () => {
		const answers = [
			make(1, "a", day(1)),
			make(2, "b", day(2)),
			make(3, "c", day(8)),
			make(4, "d", day(10)),
			make(5, "e", day(14)),
		];
		const kpis = surveyKpis(portal, answers);
		expect(kpis.last7).toMatchObject({ count: 3, previous: 2, hasPreviousWeek: true });
		expect(kpis.uniqueMails).toBe(5);
		expect(kpis.peak?.count).toBe(1);
		expect(kpis.perActiveDay).toBe(1);
	});

	it("counts retaking emails once and finds the peak day", () => {
		const kpis = surveyKpis(portal, [make(1, "a", day(1)), make(2, "a", day(1, 15)), make(3, "b", day(3))]);
		expect(kpis.uniqueMails).toBe(2);
		expect(kpis.peak?.count).toBe(2);
		expect(kpis.perActiveDay).toBe(1.5);
	});

	it("reports the optional-question share and the least answered one", () => {
		const kpis = surveyKpis(portal, portal.answers);
		const optional = portal.latest.questions.filter((q) => !q.required).length;
		if (!optional) expect(kpis.optional).toBeNull();
		else {
			expect(kpis.optional?.count).toBe(optional);
			expect(kpis.optional?.share).toBeGreaterThanOrEqual(0);
			expect(kpis.optional?.share).toBeLessThanOrEqual(1);
			expect(kpis.optional?.lowest?.number).toBeGreaterThan(0);
		}
	});

	it("returns empty stats for no answers", () => {
		const kpis = surveyKpis(portal, []);
		expect(kpis.last7).toBeNull();
		expect(kpis.perActiveDay).toBeNull();
		expect(kpis.peak).toBeNull();
	});
});

describe("test kpis", () => {
	const at = (d: number) => new Date(2026, 9, d, 10);

	it("counts retakers, first-attempt pass rate, mean and median", () => {
		const all = [
			answer(1, "a", at(1), { score: 5, passed: false, attemptsOf: 2 }),
			answer(2, "a", at(2), { score: 9, passed: true, attemptNo: 2, attemptsOf: 2 }),
			answer(3, "b", at(1), { score: 8, passed: true }),
			answer(4, "c", at(3), { score: 3, passed: false }),
		];
		const units = [all[1], all[2], all[3]];
		const kpis = testKpis(units, all, []);
		expect(kpis.participants).toBe(3);
		expect(kpis.attempts).toBe(3);
		expect(kpis.attemptsTotal).toBe(4);
		expect(kpis.retakers).toBe(1);
		expect(kpis.passed).toBe(2);
		expect(kpis.passRate).toBeCloseTo(2 / 3, 10);
		expect(kpis.firstAttemptPassRate).toBeCloseTo(1 / 3, 10);
		expect(kpis.avgCorrect).toBeCloseTo((9 + 8 + 3) / 3, 10);
		expect(kpis.avgScore).toBeCloseTo((0.9 + 0.8 + 0.3) / 3, 10);
		expect(kpis.medianCorrect).toBe(8);
	});

	it("counts the first attempt by its all-time number, not the first one in the period", () => {
		const late = answer(1, "a", at(5), { passed: true, attemptNo: 2, attemptsOf: 2 });
		const kpis = testKpis([late], [late], []);
		expect(kpis.firstAttemptPassRate).toBeNull();
		expect(kpis.retakers).toBe(1);
	});

	it("flags the first question with a suspicious key and the worst one", () => {
		const stat = (flags: ("key" | "hard")[], p: number) => ({
			questionId: "x",
			n: 30,
			p,
			d: 0,
			options: [],
			flags,
		});
		const kpis = testKpis(
			[],
			[],
			[
				{ number: 1, stat: stat([], 0.8) },
				{ number: 2, stat: stat(["hard"], 0.2) },
				{ number: 3, stat: stat(["key", "hard"], 0.1) },
			],
		);
		expect(kpis.flagged).toBe(2);
		expect(kpis.keyQuestionNumber).toBe(3);
		expect(kpis.worst).toEqual({ number: 3, p: 0.1 });
		expect(kpis.checkedQuestions).toBe(3);
	});

	it("median of an even list is the middle mean", () => {
		expect(median([1, 2, 3, 10])).toBe(2.5);
		expect(median([])).toBeNull();
	});
});

describe("cumulative pass series", () => {
	const at = (d: number) => new Date(2026, 9, d, 10);
	const days = ["2026-10-01", "2026-10-02", "2026-10-03"];

	it("counts people so far and how many of them passed under the attempt mode", () => {
		const all = [
			answer(1, "a", at(1), { score: 3, passed: false }),
			answer(2, "a", at(3), { score: 9, passed: true, attemptNo: 2, attemptsOf: 2 }),
			answer(3, "b", at(2), { score: 8, passed: true }),
		];
		expect(cumulativePassSeries(all, days, "last")).toEqual([
			{ day: days[0], took: 1, passed: 0 },
			{ day: days[1], took: 2, passed: 1 },
			{ day: days[2], took: 2, passed: 2 },
		]);
		expect(cumulativePassSeries(all, days, "all").map((p) => p.took)).toEqual([1, 2, 3]);
	});

	it("leaves attempts without a verdict out of the people count", () => {
		const all = [answer(1, "a", at(1), { passed: null }), answer(2, "b", at(1), { passed: true })];
		expect(cumulativePassSeries(all, days, "last")[0]).toEqual({ day: days[0], took: 1, passed: 1 });
	});
});

describe("line groups", () => {
	const choice = portal.latest.questions.find((q) => q.id === "q4");

	it("splits a choice question into one group per option plus skipped answers", () => {
		if (!choice) throw new Error("fixture has no q4");
		const groups = lineGroups(choice, portal.answers);
		expect(groups.filter((g) => g.kind === "option")).toHaveLength(choice.answers.length);
		const range = { from: new Date(2026, 0, 1), to: new Date(2027, 0, 1) };
		const series = groupedDailySeries(portal.answers, range, choice.id, groups);
		for (const group of groups.filter((g) => g.kind === "option")) {
			const total = series.reduce((sum, point) => sum + point.values[group.key], 0);
			expect(total).toBe(
				portal.answers.filter((a) => chosenIds(a, choice.id).some((id) => group.optionIds.includes(id))).length,
			);
		}
	});

	it("keeps the five biggest options and folds the rest into other when crowded", () => {
		const options = Array.from({ length: 8 }, (_, i) => ({ id: `o${i}`, title: `O${i}`, correct: false as const }));
		const question = { id: "q", title: "Q", type: "one" as const, required: true, answers: options };
		const mk = (id: number, option: string): FormAnswer =>
			({
				...answer(id, `u${id}`, new Date(2026, 9, 1)),
				answers: [{ questionId: "q", answersIds: { [option]: true } }],
			}) as FormAnswer;
		const answers = [mk(1, "o7"), mk(2, "o7"), mk(3, "o6"), mk(4, "o5"), mk(5, "o4"), mk(6, "o3"), mk(7, "o0")];
		const groups = lineGroups(question, answers);
		expect(groups.map((g) => g.kind)).toEqual(["option", "option", "option", "option", "option", "other"]);
		expect(groups[5]).toMatchObject({ kind: "other", hidden: 3 });
	});

	it("picks the first well-splitting choice question as default line", () => {
		const choices = portal.latest.questions.filter(
			(q) => q.type === "one" || q.type === "many" || q.type === "select",
		);
		expect(defaultLineQuestion(choices)).not.toBeNull();
	});
});

describe("compare table", () => {
	it("row answers add up to the total for a single-choice line question", () => {
		const line = portal.latest.questions.find((q) => q.id === "q1");
		const column = portal.latest.questions.find((q) => q.id === "q4");
		if (!line || !column) throw new Error("fixture questions are missing");
		const groups = lineGroups(line, portal.answers).filter((g) => g.kind === "option");
		const table = compareTable(portal.answers, line.id, groups, column);
		expect(table.rows.reduce((sum, row) => sum + row.answers, 0)).toBe(table.total.answers);
		expect(table.columns).toHaveLength(column.answers.length);
		for (const row of table.rows) for (const cell of row.cells) if (cell) expect(cell.share).toBeLessThanOrEqual(1);
	});
});

describe("version markers", () => {
	it("marks every version after the first at its start day", () => {
		const first = { ...portal.latest, index: 0, firstAnswerAt: new Date(2026, 9, 1) };
		const second = { ...portal.latest, index: 1, firstAnswerAt: new Date(2026, 9, 3) };
		expect(versionMarkers([first, second], ["2026-10-01", "2026-10-02", "2026-10-03"])).toEqual([
			{ index: 2, number: 2 },
		]);
	});
});

describe("results without a pass verdict", () => {
	const at = new Date(2026, 9, 1, 10);
	const range = { from: new Date(2026, 9, 1), to: new Date(2026, 9, 1) };
	const list = [
		answer(1, "a", at, { score: 5, passed: true }),
		answer(2, "b", at, { score: 5, passed: false }),
		answer(3, "c", at, { score: 5, passed: null }),
	];

	it("keeps them out of the daily pass and fail counts", () => {
		expect(dailyPassSeries(list, range)).toEqual([{ date: "2026-10-01", passed: 1, failed: 1 }]);
	});

	it("keeps them out of passed and failed in the histogram but still counts them", () => {
		const bucket = scoreHistogram(list, 10)[5];
		expect(bucket).toMatchObject({ passed: 1, failed: 1, neutral: 1 });
	});
});

describe("compare weeks table", () => {
	it("makes one row per week with answers and a total", () => {
		const column = portal.latest.questions.find((q) => q.id === "q4");
		if (!column) throw new Error("fixture has no q4");
		const times = portal.answers.map((a) => a.createdAt.getTime());
		const weeks = weekBlocks({ from: new Date(Math.min(...times)), to: new Date(Math.max(...times)) });
		expect(weeks.length).toBeGreaterThan(1);
		const table = compareWeeksTable(portal.answers, weeks, column);
		expect(table.rows.every((row) => row.answers > 0)).toBe(true);
		expect(table.rows.reduce((sum, row) => sum + row.answers, 0)).toBe(table.total.answers);
	});
});

describe("numeric bins", () => {
	it("cuts integer answers into whole-number ranges", async () => {
		const { allQuestionTypesForm } = await import("@sb/quizAllTypesFixture");
		const { summarizeQuestion } = await import("./questionSummaries");
		const data = allQuestionTypesForm(60);
		const summary = summarizeQuestion(data, "n1", data.answers);
		if (summary.kind !== "numeric") throw new Error("not numeric");
		for (const bin of summary.bins) {
			expect(Number.isInteger(bin.from)).toBe(true);
			expect(Number.isInteger(bin.to)).toBe(true);
		}
		expect(summary.bins.reduce((sum, bin) => sum + bin.count, 0)).toBe(summary.answered);
	});

	it("keeps the exact maximum on the last bin for floating-point values", async () => {
		const { summarizeQuestion } = await import("./questionSummaries");
		const base = portal;
		const answers = [0.07, 10.5, 25.1, 40.2, 60.4, 98.3].map((value, idx) => ({
			id: idx + 1,
			userMail: `u${idx}`,
			createdAt: new Date(2026, 9, 1),
			version: 0,
			attemptNo: 1,
			attemptsOf: 1,
			score: 0,
			successful: null,
			threshold: null,
			startedAt: null,
			timedOut: false,
			answers: [{ questionId: "nf", answersIds: { v: value } }],
		}));
		const question = {
			id: "nf",
			title: "nf",
			type: "number" as const,
			answers: [{ id: "v", title: "v", correct: false }],
		};
		const data = {
			...base,
			versions: [{ ...base.versions[0], questions: [question] }],
			latest: { ...base.latest, questions: [question] },
		};
		const summary = summarizeQuestion(data, "nf", answers);
		if (summary.kind !== "numeric") throw new Error("not numeric");
		expect(summary.bins[summary.bins.length - 1].to).toBe(98.3);
	});
});

describe("date distribution", () => {
	it("counts single dates per day and finds the median", () => {
		const result = dateDistribution(
			[
				{ day: "2026-10-01", count: 2 },
				{ day: "2026-10-03", count: 1 },
			],
			[],
		);
		expect(result?.bins.map((bin) => bin.count)).toEqual([2, 0, 1]);
		expect(result?.weekly).toBe(false);
		expect(result?.median?.getDate()).toBe(1);
	});

	it("counts every day covered by a period and the typical length", () => {
		const result = dateDistribution(
			[],
			[
				{ from: new Date(2026, 9, 1), to: new Date(2026, 9, 3) },
				{ from: new Date(2026, 9, 2), to: new Date(2026, 9, 2) },
			],
		);
		expect(result?.bins.map((bin) => bin.count)).toEqual([1, 2, 1]);
		expect(result?.typicalLength).toBe(2);
	});

	it("switches to weekly bins over 45 days", () => {
		const result = dateDistribution(
			[
				{ day: "2026-01-01", count: 1 },
				{ day: "2026-03-31", count: 1 },
			],
			[],
		);
		expect(result?.weekly).toBe(true);
		expect(result?.bins.reduce((sum, bin) => sum + bin.count, 0)).toBe(2);
	});

	it("clamps a very long range to a bounded number of bins", () => {
		const result = dateDistribution([], [{ from: new Date(1900, 0, 1), to: new Date(2026, 0, 1) }]);
		expect(result?.bins.length).toBeLessThanOrEqual(520);
		expect(result?.bins.reduce((sum, bin) => sum + bin.count, 0)).toBeGreaterThan(40000);
	});

	it("returns null without dates", () => {
		expect(dateDistribution([], [])).toBeNull();
	});

	it("combines single dates and periods when both are present", () => {
		const result = dateDistribution(
			[{ day: "2026-10-01", count: 2 }],
			[{ from: new Date(2026, 9, 2), to: new Date(2026, 9, 3) }],
		);
		expect(result?.earliest.getDate()).toBe(1);
		expect(result?.latest.getDate()).toBe(3);
		expect(result?.bins.map((bin) => bin.count)).toEqual([2, 1, 1]);
	});
});

it("takes duration median only from selected attempts with a known start", () => {
	const at = new Date("2026-11-01T10:03:00Z");
	const units = [60, 120, 180, null].map((seconds, index) =>
		answer(index, String(index), at, {
			startedAt: seconds === null ? null : new Date(at.getTime() - seconds * 1000),
		}),
	);
	expect(testKpis(units, units, []).medianDuration).toBe(120);
	expect(testKpis(units.slice(0, 2), units, []).medianDuration).toBe(90);
	expect(testKpis(units.slice(3), units, []).medianDuration).toBeNull();
});
