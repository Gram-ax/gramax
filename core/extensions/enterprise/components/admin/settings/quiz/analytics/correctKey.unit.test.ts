import type { QuizStoredQuestion } from "../types/QuizComponentTypes";
import { correctRange, formatCorrectRange, matrixCorrectColumns, rankingCorrectness } from "./correctKey";
import type { FormAnswer } from "./types";

const question = (extra: Partial<QuizStoredQuestion>): QuizStoredQuestion => ({
	id: "q",
	title: "Q",
	type: "number",
	answers: [],
	...extra,
});

const answer = (id: number, values: Record<string, unknown>): FormAnswer => ({
	id,
	userMail: `u${id}`,
	createdAt: new Date(2026, 9, 1),
	startedAt: null,
	timedOut: false,
	version: 0,
	attemptNo: 1,
	attemptsOf: 1,
	score: null,
	successful: null,
	threshold: null,
	answers: [{ questionId: "q", answersIds: values }] as FormAnswer["answers"],
});

describe("correctRange", () => {
	it("widens a numeric key by its tolerance", () => {
		const range = correctRange(question({ correctValue: 20, tolerance: 5 }));
		expect(range).toMatchObject({ from: 15, to: 25 });
		expect(formatCorrectRange(range as NonNullable<typeof range>, String)).toBe("20 ± 5");
	});

	it("uses the correct maximum for a rating", () => {
		const range = correctRange(question({ type: "rating", correctValue: 4, correctMax: 5 }));
		expect(formatCorrectRange(range as NonNullable<typeof range>, String)).toBe("4–5");
	});

	it("has no range without a key or for other types", () => {
		expect(correctRange(question({}))).toBeNull();
		expect(correctRange(question({ type: "text", correctValue: 1 }))).toBeNull();
	});
});

describe("rankingCorrectness", () => {
	const ranking = question({
		type: "ranking",
		answers: [
			{ id: "a", title: "A", correct: null, correctPosition: 1 },
			{ id: "b", title: "B", correct: null, correctPosition: 2 },
		],
	});

	it("counts the exact order and per-item correct places", () => {
		const result = rankingCorrectness(
			[
				answer(1, { a: 1, b: 2 }),
				answer(2, { a: 1, b: 3 }),
				answer(3, { a: 2, b: 1 }),
				answer(4, { a: 1, b: 2 }),
			],
			ranking,
		);
		expect(result?.exactShare).toBe(0.5);
		expect(result?.placedRight.get("a")).toBe(0.75);
		expect(result?.placedRight.get("b")).toBe(0.5);
	});

	it("is null without correct positions", () => {
		expect(rankingCorrectness([], question({ type: "ranking" }))).toBeNull();
	});
});

describe("matrixCorrectColumns", () => {
	it("splits a multi-column key", () => {
		const matrix = question({
			type: "matrix",
			answers: [{ id: "r1", title: "R", correct: null, correctColumn: "c1,c2" }],
		});
		expect([...(matrixCorrectColumns(matrix).get("r1") ?? [])]).toEqual(["c1", "c2"]);
	});
});
