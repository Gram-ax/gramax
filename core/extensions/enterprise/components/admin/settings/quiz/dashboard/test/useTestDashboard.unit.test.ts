import { getQuizFixture } from "@sb/quizAnalyticsFixtures";
import { quizFormSummariesFixture } from "@sb/quizFormSummaries";
import { act, renderHook } from "@testing-library/react";
import { toFormData } from "../../analytics/formData";
import { MIN_ITEM_N } from "../../analytics/itemStats";
import type { FormData } from "../../analytics/types";
import { useTestDashboard } from "./useTestDashboard";

const ib = toFormData(101, getQuizFixture("ib").dto);
const laptop = ib.latest.questions.find((question) => question.title.startsWith("Вы потеряли рабочий ноутбук"));
if (!laptop) throw new Error("fixture lost the laptop item");
const reportKey = laptop.answers.find((answer) => answer.title.startsWith("Сразу сообщить в службу ИБ"))?.id ?? "";

const render = (data: FormData, version: string | null = null) =>
	renderHook((props) => useTestDashboard(props), { initialProps: { data, version, range: {} } });

describe("useTestDashboard", () => {
	it("starts on the last attempt with the threshold of the viewed version", () => {
		const hook = render(ib);
		expect(hook.result.current.mode).toBe("last");
		expect(hook.result.current.threshold).toBe(ib.latest.settings?.countOfCorrectAnswers);
		expect(hook.result.current.isRecalculated).toBe(false);
	});

	it("counts every attempt in mode all and one per participant otherwise", () => {
		const hook = render(ib);
		const participants = hook.result.current.kpis.participants;
		expect(hook.result.current.kpis.attempts).toBe(participants);

		act(() => hook.result.current.setMode("all"));
		expect(hook.result.current.kpis.attempts).toBe(ib.answers.length);
		expect(hook.result.current.kpis.attempts).toBeGreaterThan(participants);
		expect(hook.result.current.kpis.participants).toBe(participants);

		act(() => hook.result.current.setMode("first"));
		expect(hook.result.current.kpis.attempts).toBe(participants);
	});

	it("changes the pass rate with the threshold and restores it on reset", () => {
		const hook = render(ib);
		const initial = hook.result.current.kpis.passRate;

		act(() => hook.result.current.setThreshold(1));
		const lenient = hook.result.current.kpis.passRate ?? 0;
		act(() => hook.result.current.setThreshold(hook.result.current.maxThreshold));
		const strict = hook.result.current.kpis.passRate ?? 0;
		expect(lenient).toBeGreaterThan(strict);
		expect(hook.result.current.isRecalculated).toBe(true);

		act(() => hook.result.current.reset());
		expect(hook.result.current.kpis.passRate).toBe(initial);
		expect(hook.result.current.isRecalculated).toBe(false);
	});

	it("previews a key on the lost laptop question without touching the report", () => {
		const hook = render(ib);
		const before = hook.result.current.kpis;
		const row = hook.result.current.rows.find((item) => item.question.id === laptop.id);
		if (!row) throw new Error("laptop row missing");

		const preview = hook.result.current.previewKey(row.question, { questionId: laptop.id, answerIds: [reportKey] });
		expect(preview.passRate ?? 0).toBeGreaterThan(before.passRate ?? 0);
		expect(preview.p ?? 0).toBeGreaterThan(row.stat.p);
		expect(row.testKey).toEqual(
			laptop.answers.filter((answer) => answer.correct === true).map((answer) => answer.id),
		);
		expect(hook.result.current.kpis).toEqual(before);
		expect(hook.result.current.isRecalculated).toBe(false);
	});

	it("gives no remarks while a question has fewer than the minimum participants", () => {
		const few = { ...ib, answers: ib.answers.slice(0, MIN_ITEM_N - 1) };
		const hook = render(few);
		expect(hook.result.current.rows.length).toBeGreaterThan(0);
		for (const row of hook.result.current.rows) {
			expect(row.stat.n).toBeLessThan(MIN_ITEM_N);
			expect(row.stat.flags).toEqual([]);
		}

		const full = render(ib);
		expect(full.result.current.rows.some((row) => row.stat.flags.length > 0)).toBe(true);
	});

	it("offers a recalculation only for choice questions", () => {
		const hook = render(ib);
		const byType = new Map(hook.result.current.rows.map((row) => [row.question.type, row.canRecalc]));
		expect(byType.get("one")).toBe(true);
		for (const [type, canRecalc] of byType)
			if (!["one", "many", "select"].includes(type)) expect(canRecalc).toBe(false);
	});

	it("filters attempts by score and week independently", () => {
		const hook = render(ib);
		const { units, weeks } = hook.result.current;
		const score = units[0].score;
		const matching = units.filter((unit) => unit.score === score);
		expect(matching.length).toBeLessThan(units.length);
		expect(hook.result.current.attemptsWeek).toBeUndefined();
		expect(hook.result.current.attemptsRowFilter).toBeUndefined();

		act(() => hook.result.current.toggleBin(score));
		expect(units.filter((unit) => hook.result.current.attemptsRowFilter?.(unit))).toEqual(matching);

		act(() => hook.result.current.toggleWeek(weeks[0].from));
		expect(units.filter((unit) => hook.result.current.attemptsRowFilter?.(unit))).toEqual(matching);
		const week = hook.result.current.attemptsWeek;
		expect(week?.from.getTime()).toBeLessThan(week?.to.getTime() ?? 0);

		act(() => hook.result.current.toggleBin(score));
		act(() => hook.result.current.toggleWeek(weeks[0].from));
		expect(hook.result.current.attemptsWeek).toBeUndefined();
		expect(hook.result.current.attemptsRowFilter).toBeUndefined();
	});

	it("matches the stored result of every answer and the stored pass share by default", () => {
		const hook = render(ib);
		act(() => hook.result.current.setMode("all"));
		const stored = ib.answers.filter((answer) => answer.successful).length / ib.answers.length;
		expect(hook.result.current.kpis.passRate).toBeCloseTo(stored, 10);
	});

	it("scores each answer with its own version threshold until a threshold is chosen", () => {
		const thresholds = [5, 14, ...ib.versions.slice(2).map(() => 12)];
		const versions = ib.versions.map((version, index) => ({
			...version,
			settings: { ...version.settings, mode: "test" as const, countOfCorrectAnswers: thresholds[index] },
		}));
		const mixed: FormData = {
			...ib,
			versions,
			latest: versions[versions.length - 1],
			answers: ib.answers.map((answer) => ({
				...answer,
				threshold: thresholds[answer.version],
				successful: (answer.score ?? 0) >= thresholds[answer.version],
			})),
		};
		const hook = render(mixed);
		act(() => hook.result.current.setMode("all"));
		const stored = new Map(mixed.answers.map((answer) => [answer.id, answer.successful]));
		expect(hook.result.current.units).toHaveLength(mixed.answers.length);
		for (const unit of hook.result.current.units) expect(unit.passed).toBe(stored.get(unit.id));
		expect(new Set(mixed.answers.map((answer) => answer.version)).size).toBeGreaterThan(1);

		act(() => hook.result.current.setThreshold(12));
		const forced = hook.result.current.units.filter((unit) => unit.passed !== stored.get(unit.id));
		expect(forced.length).toBeGreaterThan(0);
	});

	it("scores two answers of one version with their own thresholds when only the threshold changed", () => {
		const version = ib.latest.index;
		const own = ib.answers.filter((answer) => answer.version === version).slice(0, 40);
		const top = own.reduce((max, answer) => Math.max(max, answer.score ?? 0), 0);
		const mixed: FormData = {
			...ib,
			answers: own.map((answer, i) => {
				const threshold = i % 2 ? top : 1;
				return { ...answer, threshold, successful: (answer.score ?? 0) >= threshold };
			}),
		};
		const hook = render(mixed, ib.latest.hash);
		act(() => hook.result.current.setMode("all"));
		const stored = new Map(mixed.answers.map((answer) => [answer.id, answer.successful]));
		expect(new Set(mixed.answers.map((answer) => answer.threshold)).size).toBe(2);
		expect(new Set(mixed.answers.map((answer) => answer.successful)).size).toBe(2);
		for (const unit of hook.result.current.units) expect(unit.passed).toBe(stored.get(unit.id));
	});

	it("matches the forms list on average score and pass rate for a form with a conditional question", () => {
		const hook = render(ib);
		const form = quizFormSummariesFixture().find((item) => item.articleId === 101);
		expect(form?.avgScore).toBeDefined();
		expect(hook.result.current.kpis.avgScore).toBeCloseTo(form?.avgScore ?? 0, 10);
		expect(hook.result.current.kpis.passRate).toBeCloseTo(form?.passRate ?? 0, 10);
	});

	it("clamps a chosen threshold to the maximum of the viewed version", () => {
		const hook = render(ib);
		act(() => hook.result.current.setThreshold(hook.result.current.maxThreshold + 5));
		expect(hook.result.current.threshold).toBe(hook.result.current.maxThreshold);
	});
});

it("scopes duration by period, version and attempt mode, detecting timed older versions", () => {
	const versions = ib.versions.map((v, i) => ({
		...v,
		settings: { ...v.settings, timeLimit: i === 0 ? 3 : undefined },
	}));
	const base = { ...ib.answers[0], version: 0, userMail: "same", timedOut: false };
	const answers = [60, 120, 180].map((seconds, i) => ({
		...base,
		id: i + 1,
		attemptNo: i + 1,
		attemptsOf: 3,
		createdAt: new Date(`2026-10-0${i + 1}T10:00:00Z`),
		startedAt: new Date(new Date(`2026-10-0${i + 1}T10:00:00Z`).getTime() - seconds * 1000),
	}));
	const data = { ...ib, versions, latest: versions[versions.length - 1], answers };
	const hook = renderHook((props) => useTestDashboard(props), {
		initialProps: {
			data,
			version: null as string | null,
			range: { from: new Date("2026-10-02"), to: new Date("2026-10-03T23:59:59Z") },
		},
	});
	expect(hook.result.current.showDuration).toBe(true);
	expect(hook.result.current.kpis.medianDuration).toBe(180);
	act(() => hook.result.current.setMode("all"));
	expect(hook.result.current.kpis.medianDuration).toBe(150);
	hook.rerender({
		data,
		version: data.latest.hash,
		range: { from: new Date("2026-10-02"), to: new Date("2026-10-03T23:59:59Z") },
	});
	expect(hook.result.current.showDuration).toBe(false);
	expect(hook.result.current.kpis.medianDuration).toBeNull();
});

it("labels explicitly reapplied thresholds as recalculation and preserves timeout facts", () => {
	const versions = ib.versions.map((version) => ({
		...version,
		settings: { ...version.settings, countOfCorrectAnswers: 1 },
	}));
	const data = {
		...ib,
		versions,
		latest: versions[versions.length - 1],
		answers: [{ ...ib.answers[0], timedOut: true, score: 0, successful: false, threshold: 1, answers: [] }],
	};
	const hook = render(data);
	expect(hook.result.current.units[0]).toMatchObject({ timedOut: true, passed: false });
	act(() => hook.result.current.setThreshold(1));
	expect(hook.result.current.isRecalculated).toBe(true);
	expect(hook.result.current.units[0].timedOut).toBe(true);
	act(() => hook.result.current.reset());
	expect(hook.result.current.units[0].passed).toBe(false);
});

it("keeps duration visible when a later technical snapshot of the same question version removes its limit", () => {
	const versions = ib.versions.map((version) => ({
		...version,
		settings: { ...version.settings, timeLimit: undefined },
	}));
	const original = ib.answers.find((answer) => answer.version === ib.latest.index)!;
	const timed = { ...original, startedAt: new Date(original.createdAt.getTime() - 60_000), timedOut: true };
	const data = { ...ib, versions, latest: versions[versions.length - 1], answers: [timed] };
	const hook = render(data, data.latest.hash);
	expect(hook.result.current.showDuration).toBe(true);
	expect(hook.result.current.kpis.medianDuration).toBe(60);
});
