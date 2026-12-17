import { getQuizFixture } from "@sb/quizAnalyticsFixtures";
import type { QuizStoredQuestion } from "../types/QuizComponentTypes";
import { toFormData } from "./formData";
import { summarizeQuestion } from "./questionSummaries";
import { type ChoiceFilter, chosenIds, dashboardQuestions, matchesFilter, seenBy } from "./surveyFilters";
import type { FormAnswer, FormData, FormVersion } from "./types";

const portal = toFormData(102, getQuizFixture("portal-feedback").dto);

const count = (data: FormData, id: string, answers: FormAnswer[]) => {
	const s = summarizeQuestion(data, id, answers);
	if (s.kind !== "choice") throw new Error("not choice");
	return s;
};

describe("portal survey", () => {
	it("q5 is seen exactly by those who chose q4-b or q4-c", () => {
		const expected = portal.answers.filter((a) => chosenIds(a, "q4").some((id) => id === "q4-b" || id === "q4-c"));
		expect(expected.length).toBeGreaterThan(0);
		expect(seenBy(portal, "q5", portal.answers).map((a) => a.id)).toEqual(expected.map((a) => a.id));
	});

	it("a filter on q2-f shrinks every card except q2", () => {
		const filter: ChoiceFilter = new Map([["q2", new Set(["q2-f"])]]);
		const filtered = portal.answers.filter((a) => matchesFilter(a, filter));
		expect(filtered.length).toBeLessThan(portal.answers.length);
		for (const q of ["q1", "q4"]) {
			const own = filtered.filter((a) => matchesFilter(a, filter, q));
			expect(own).toEqual(filtered);
			expect(summarizeQuestion(portal, q, filtered).seen).toBeLessThan(
				summarizeQuestion(portal, q, portal.answers).seen,
			);
		}
		const exceptQ2 = portal.answers.filter((a) => matchesFilter(a, filter, "q2"));
		expect(exceptQ2).toEqual(portal.answers);
	});

	it("ORs within a question and ANDs between questions", () => {
		const either: ChoiceFilter = new Map([["q2", new Set(["q2-a", "q2-b"])]]);
		const both: ChoiceFilter = new Map([...either, ["q1", new Set(["q1-a"])]]);
		const eitherN = portal.answers.filter((a) => matchesFilter(a, either)).length;
		const bothN = portal.answers.filter((a) => matchesFilter(a, both)).length;
		expect(bothN).toBeGreaterThan(0);
		expect(bothN).toBeLessThan(eitherN);
	});

	it("choice summary counts options of seen answers", () => {
		const s = count(portal, "q1", portal.answers);
		expect(s.seen).toBe(portal.answers.length);
		expect(s.options.reduce((a, o) => a + o.count, 0)).toBe(s.answered);
	});

	it("dashboardQuestions are the latest version questions", () => {
		expect(dashboardQuestions(portal).map((q) => q.id)).toEqual(portal.latest.questions.map((q) => q.id));
	});
});

const q = (id: string, extra: Partial<QuizStoredQuestion> = {}): QuizStoredQuestion => ({
	id,
	type: "one",
	title: id,
	answers: [
		{ id: `${id}-a`, title: "a", correct: null },
		{ id: `${id}-b`, title: "b", correct: null },
	],
	...extra,
});

const version = (index: number, questions: QuizStoredQuestion[]): FormVersion => ({
	index,
	hash: `h${index}`,
	firstAnswerAt: new Date(2026, 0, index + 1),
	latestAt: new Date(2026, 0, index + 1),
	questions,
	settings: { mode: "survey" },
});

const reply = (id: number, v: number, answers: Record<string, Record<string, unknown>>): FormAnswer => ({
	id,
	userMail: `u${id}@x.ru`,
	createdAt: new Date(2026, 0, 10 + id),
	startedAt: null,
	timedOut: false,
	version: v,
	attemptNo: 1,
	attemptsOf: 1,
	score: null,
	successful: null,
	threshold: null,
	answers: Object.entries(answers).map(([questionId, answersIds]) => ({ questionId, answersIds }) as never),
});

const form = (versions: FormVersion[], answers: FormAnswer[]): FormData => ({
	articleId: 1,
	mode: "survey",
	versions,
	latest: versions[versions.length - 1],
	answers,
});

describe("versions", () => {
	const v0 = version(0, [q("x")]);
	const v1 = version(1, [q("x"), q("y")]);
	const data = form(
		[v0, v1],
		[
			reply(1, 0, { x: { "x-a": true } }),
			reply(2, 1, { x: { "x-a": true }, y: { "y-a": true } }),
			reply(3, 1, { x: { "x-b": true } }),
		],
	);

	it("question absent in an old version ignores that version's answers", () => {
		expect(seenBy(data, "y", data.answers).map((a) => a.id)).toEqual([2, 3]);
		expect(summarizeQuestion(data, "y", data.answers).seen).toBe(2);
		expect(summarizeQuestion(data, "x", data.answers).seen).toBe(3);
	});

	it("question removed in the latest version is not a card and has no seen in it", () => {
		const removed = form([v1, version(2, [q("x")])], [reply(1, 0, { y: { "y-a": true } })]);
		expect(dashboardQuestions(removed).map((c) => c.id)).toEqual(["x"]);
		expect(seenBy(removed, "y", removed.answers).map((a) => a.id)).toEqual([1]);
	});

	it("showIf is evaluated against the answer's own version", () => {
		const gated = version(0, [q("g"), q("h", { showIf: ["g-a"] })]);
		const open = version(1, [q("g"), q("h")]);
		const d = form(
			[gated, open],
			[
				reply(1, 0, { g: { "g-b": true } }),
				reply(2, 0, { g: { "g-a": true } }),
				reply(3, 1, { g: { "g-b": true } }),
			],
		);
		expect(seenBy(d, "h", d.answers).map((a) => a.id)).toEqual([2, 3]);
	});
});

describe("summaries by kind", () => {
	const questions: QuizStoredQuestion[] = [
		{ id: "t", type: "text", title: "t", answers: [{ id: "t-1", title: "", correct: null }] },
		{ id: "d", type: "date", title: "d", answers: [{ id: "d-1", title: "", correct: null }] },
		{ id: "u", type: "user", title: "u", answers: [{ id: "u-1", title: "", correct: null }] },
		{ id: "n", type: "number", title: "n", answers: [{ id: "n-1", title: "", correct: null }] },
		{ id: "s", type: "scale", title: "s", answers: [{ id: "s-1", title: "", correct: null }] },
		q("r", {
			type: "ranking",
			answers: [
				{ id: "r-a", title: "a", correct: null },
				{ id: "r-b", title: "b", correct: null },
			],
		}),
		q("m", {
			type: "matrix",
			columns: [
				{ id: "c1", title: "1" },
				{ id: "c2", title: "2" },
			],
			notApplicable: true,
		}),
	];
	const ver = version(0, questions);
	const data = form(
		[ver],
		[
			reply(1, 0, {
				t: { "t-1": "hello" },
				d: { "d-1": "2026-01-05" },
				u: {
					"u-1": [
						{ email: "a@x.ru", name: "A" },
						{ email: "b@x.ru", name: "B" },
					],
				},
				n: { "n-1": 1 },
				s: { "s-1": 4 },
				r: { "r-a": 1, "r-b": 2 },
				m: { "m-a": "c1", "m-b": "n/a" },
			}),
			reply(2, 0, {
				t: { "t-1": "  " },
				d: { "d-1": "2026-01-05/2026-01-07" },
				u: { "u-1": [{ email: "a@x.ru", name: "A" }] },
				n: { "n-1": 4 },
				s: { "s-1": 4 },
				r: { "r-a": 2, "r-b": 1 },
				m: { "m-a": "c1", "m-b": "c2" },
			}),
			reply(3, 0, { n: { "n-1": 10 }, s: { "s-1": 2 }, r: { "r-a": 1, "r-b": 2 } }),
		],
	);
	const sum = (id: string) => summarizeQuestion(data, id, data.answers);

	it("text lists non-blank values with the attempt id", () => {
		expect(sum("t")).toMatchObject({
			kind: "text",
			items: [{ answerId: 1, userMail: "u1@x.ru", text: "hello" }],
			seen: 3,
			answered: 1,
		});
	});

	it("date splits single days and ranges", () => {
		expect(sum("d")).toMatchObject({
			kind: "date",
			byDay: [{ day: "2026-01-05", count: 1 }],
			rangeDays: [{ days: 3, count: 1 }],
		});
	});

	it("user ranks by mentions", () => {
		expect(sum("u")).toMatchObject({
			kind: "user",
			top: [
				{ email: "a@x.ru", count: 2 },
				{ email: "b@x.ru", count: 1 },
			],
		});
	});

	it("numeric gives bins, mean and median", () => {
		const s = sum("n");
		if (s.kind !== "numeric") throw new Error();
		expect(s.mean).toBe(5);
		expect(s.median).toBe(4);
		expect(s.bins.reduce((a, b) => a + b.count, 0)).toBe(3);
		expect(s.bins[0].from).toBe(1);
		expect(s.bins[s.bins.length - 1].to).toBe(10);
	});

	it("scale counts distinct values", () => {
		expect(sum("s")).toMatchObject({
			kind: "scale",
			values: [
				{ value: 2, count: 1 },
				{ value: 4, count: 2 },
			],
			mean: 10 / 3,
		});
	});

	it("ranking averages places", () => {
		expect(sum("r")).toMatchObject({
			kind: "ranking",
			items: [
				{ answerId: "r-a", avgPlace: 4 / 3 },
				{ answerId: "r-b", avgPlace: 5 / 3 },
			],
		});
	});

	it("matrix counts columns per row including n/a", () => {
		expect(sum("m")).toMatchObject({
			kind: "matrix",
			rows: [
				{
					rowId: "m-a",
					cells: [
						{ columnId: "c1", count: 2 },
						{ columnId: "c2", count: 0 },
						{ columnId: "n/a", count: 0 },
					],
				},
				{
					rowId: "m-b",
					cells: [
						{ columnId: "c1", count: 0 },
						{ columnId: "c2", count: 1 },
						{ columnId: "n/a", count: 1 },
					],
				},
			],
		});
	});

	it("empty input gives null mean and median without NaN", () => {
		const n = summarizeQuestion(data, "n", []);
		expect(n).toEqual({
			kind: "numeric",
			bins: [],
			mean: null,
			median: null,
			min: null,
			max: null,
			seen: 0,
			answered: 0,
		});
		expect(summarizeQuestion(data, "s", [])).toMatchObject({ values: [], mean: null });
	});
});
