import { getQuizFixture } from "@sb/quizAnalyticsFixtures";
import { act, renderHook } from "@testing-library/react";
import { toFormData } from "../../analytics/formData";
import type { FormData } from "../../analytics/types";
import { useSurveyDashboard } from "./useSurveyDashboard";

const portal = toFormData(102, getQuizFixture("portal-feedback").dto);

const render = (data: FormData, version: string | null = null, range = {}) =>
	renderHook((props) => useSurveyDashboard(props), { initialProps: { data, version, range } });

const seenOf = (hook: ReturnType<typeof render>, questionId: string) =>
	hook.result.current.cards.find((card) => card.question.id === questionId).summary.seen;

describe("useSurveyDashboard", () => {
	it("narrows every other card on a toggle but not the toggled one", () => {
		const hook = render(portal);
		const before = { q1: seenOf(hook, "q1"), q2: seenOf(hook, "q2") };
		expect(before.q1).toBe(portal.answers.length);

		act(() => hook.result.current.toggle("q2", "q2-f"));

		expect(seenOf(hook, "q1")).toBeLessThan(before.q1);
		expect(seenOf(hook, "q2")).toBe(before.q2);
		expect(hook.result.current.answers.length).toBe(seenOf(hook, "q1"));
		expect(hook.result.current.activeFilters).toEqual([
			expect.objectContaining({ questionId: "q2", answerId: "q2-f" }),
		]);
		expect([...hook.result.current.cards[1].selected]).toEqual(["q2-f"]);
	});

	it("restores everything when the same option is toggled again or filters are cleared", () => {
		const hook = render(portal);
		act(() => hook.result.current.toggle("q2", "q2-f"));
		act(() => hook.result.current.toggle("q2", "q2-f"));
		expect(hook.result.current.activeFilters).toEqual([]);
		expect(seenOf(hook, "q1")).toBe(portal.answers.length);

		act(() => hook.result.current.toggle("q1", "q1-a"));
		act(() => hook.result.current.clear());
		expect(hook.result.current.answers).toHaveLength(portal.answers.length);
	});

	it("keeps only the answers of the selected version", () => {
		const hash = portal.versions[portal.versions.length - 1].hash;
		const expected = portal.answers.filter((answer) => portal.versions[answer.version].hash === hash);
		expect(expected.length).toBeGreaterThan(0);
		expect(expected.length).toBeLessThan(portal.answers.length);

		const hook = render(portal, hash);
		expect(hook.result.current.total).toBe(expected.length);
		expect(seenOf(hook, "q1")).toBe(expected.length);

		hook.rerender({ data: portal, version: null, range: {} });
		expect(hook.result.current.total).toBe(portal.answers.length);
	});

	it("reports an empty dashboard for a period without answers", () => {
		const hook = render({ ...portal, answers: [] });
		expect(hook.result.current.isEmpty).toBe(true);
		expect(hook.result.current.chart.days).toEqual([]);
		expect(hook.result.current.kpis.uniqueMails).toBe(0);
		expect(seenOf(hook, "q1")).toBe(0);
	});

	it("reports an empty dashboard for an unknown version", () => {
		expect(render(portal, "no-such-hash").result.current.isEmpty).toBe(true);
	});

	it("builds the daily series over the requested range and applies the filter to it", () => {
		const from = new Date(2026, 8, 15);
		const to = new Date(2026, 8, 17);
		const hook = render(portal, null, { from, to });
		act(() => hook.result.current.selectLine(null));
		act(() => hook.result.current.setCumulative(false));
		expect(hook.result.current.chart.days).toEqual(["2026-09-15", "2026-09-16", "2026-09-17"]);
		const sum = () => hook.result.current.chart.series[0].values.reduce((acc, value) => acc + value, 0);
		const total = sum();

		act(() => hook.result.current.toggle("q2", "q2-f"));
		expect(sum()).toBeLessThan(total);
	});

	it("splits the chart into one cumulative line per option of the chosen question", () => {
		const hook = render(portal);
		act(() => hook.result.current.selectLine("q4"));
		const { series } = hook.result.current.chart;
		expect(series.length).toBeGreaterThan(1);
		for (const line of series) expect(line.values).toEqual([...line.values].sort((a, b) => a - b));

		act(() => hook.result.current.setCumulative(false));
		const daily = hook.result.current.chart.series;
		expect(daily[0].values.reduce((a, b) => a + b, 0)).toBe(series[0].values[series[0].values.length - 1]);
	});

	it("does not apply the filter of the line question to its own lines", () => {
		const hook = render(portal);
		act(() => hook.result.current.selectLine("q4"));
		const lastOf = (key: string) => {
			const line = hook.result.current.chart.series.find((item) => item.key === key);
			return line.values[line.values.length - 1];
		};
		const before = lastOf("q4-b");
		act(() => hook.result.current.toggle("q4", "q4-a"));
		expect(lastOf("q4-b")).toBe(before);
	});

	it("shows one question at a time and keeps the shown one when filters change", () => {
		const hook = render(portal);
		expect(hook.result.current.activeCard.question.id).toBe(hook.result.current.cards[0].question.id);
		act(() => hook.result.current.selectQuestion("q4"));
		expect(hook.result.current.activeCard.question.id).toBe("q4");
		act(() => hook.result.current.toggle("q2", "q2-f"));
		expect(hook.result.current.activeCard.question.id).toBe("q4");
	});

	it("falls back to the first question when the chosen one is gone", () => {
		const hook = render(portal);
		act(() => hook.result.current.selectQuestion("q4"));
		const without = {
			...portal,
			latest: { ...portal.latest, questions: portal.latest.questions.filter((q) => q.id !== "q4") },
		};
		hook.rerender({ data: without, version: null, range: {} });
		expect(hook.result.current.activeCard.question.id).toBe(without.latest.questions[0].id);
	});

	it("has no active question when the form has none", () => {
		const hook = render({ ...portal, latest: { ...portal.latest, questions: [] } });
		expect(hook.result.current.cards).toEqual([]);
		expect(hook.result.current.activeCard).toBeNull();
	});

	it("keeps user full name in active filter chip when cross-filtering removes that user from card summary", () => {
		const version = {
			...portal.latest,
			hash: "v1",
			questions: [
				{
					id: "city",
					type: "one" as const,
					title: "Город",
					answers: [
						{ id: "msk", title: "Москва", correct: null },
						{ id: "kzn", title: "Казань", correct: null },
					],
				},
				{
					id: "mentor",
					type: "user" as const,
					title: "Наставник",
					answers: [{ id: "m", title: "", correct: null }],
				},
			],
		};
		const userSurvey: FormData = {
			...portal,
			versions: [version],
			latest: version,
			answers: [
				{
					...portal.answers[0],
					id: 1,
					version: 0,
					userMail: "a@test.com",
					createdAt: new Date("2026-09-15T10:00:00Z"),
					answers: [
						{ questionId: "city", answersIds: { msk: true } },
						{
							questionId: "mentor",
							answersIds: { m: [{ email: "ivanov@test.com", name: "Иванов Иван" }] },
						},
					],
				},
				{
					...portal.answers[0],
					id: 2,
					version: 0,
					userMail: "b@test.com",
					createdAt: new Date("2026-09-16T10:00:00Z"),
					answers: [
						{ questionId: "city", answersIds: { kzn: true } },
						{
							questionId: "mentor",
							answersIds: { m: [{ email: "petrova@test.com", name: "Петрова Анна" }] },
						},
					],
				},
			],
		};

		const hook = render(userSurvey);
		act(() => hook.result.current.toggle("mentor", "ivanov@test.com"));
		act(() => hook.result.current.toggle("city", "kzn"));

		expect(hook.result.current.activeFilters).toContainEqual(
			expect.objectContaining({
				questionId: "mentor",
				answerId: "ivanov@test.com",
				answerTitle: "Иванов Иван",
			}),
		);
	});
});
