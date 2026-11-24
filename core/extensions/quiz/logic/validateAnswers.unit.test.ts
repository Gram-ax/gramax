import type { Question } from "@ext/markdown/elements/question/types";
import { assertValidAnswers, findInvalidAnswers, InvalidAnswersError } from "./validateAnswers";

const question = (id: string, type: Question["type"], settings: Partial<Question> = {}): Question => ({
	id,
	title: id,
	type,
	answers: {
		[`${id}-a`]: { id: `${id}-a`, title: "", type: type === "slider" ? "slider" : "number", correct: null },
	},
	...settings,
});

const questions = new Map<string, Question>([
	["age", question("age", "number", { min: 18, max: 99 })],
	["hours", question("hours", "slider", { min: 1, max: 20 })],
	["city", { id: "city", title: "City", type: "text", answers: {} }],
]);

test("values inside the limits are valid", () => {
	expect(
		findInvalidAnswers(questions, [
			{ questionId: "age", answersIds: { "age-a": 30 } },
			{ questionId: "hours", answersIds: { "hours-a": 6 } },
			{ questionId: "city", answersIds: { c: "Химки" } },
		]),
	).toEqual([]);
});

test("a value out of the limits, past the slider range or not a number is invalid", () => {
	expect(
		findInvalidAnswers(questions, [
			{ questionId: "age", answersIds: { "age-a": 150 } },
			{ questionId: "hours", answersIds: { "hours-a": 25 } },
		]),
	).toEqual(["age", "hours"]);
	expect(findInvalidAnswers(questions, [{ questionId: "age", answersIds: { "age-a": "12а" as never } }])).toEqual([
		"age",
	]);
});

test("assertValidAnswers names the invalid questions", () => {
	expect(() => assertValidAnswers(questions, [{ questionId: "age", answersIds: { "age-a": 5 } }])).toThrow(
		new InvalidAnswersError(["age"]),
	);
});

describe("structured answers", () => {
	const answer = (id: string, extra: Partial<Question["answers"][string]> = {}) => ({
		id,
		title: id,
		type: "ranking" as const,
		correct: null,
		...extra,
	});
	const structured = new Map<string, Question>([
		["nps", { id: "nps", title: "", type: "scale", min: 0, max: 10, answers: {} }],
		["stars", { id: "stars", title: "", type: "rating", max: 5, answers: {} }],
		[
			"rank",
			{ id: "rank", title: "", type: "ranking", answers: { a: answer("a"), b: answer("b"), c: answer("c") } },
		],
		[
			"grid",
			{
				id: "grid",
				title: "",
				type: "matrix",
				columns: [
					{ id: "no", title: "No" },
					{ id: "yes", title: "Yes" },
				],
				answers: { r1: answer("r1"), r2: answer("r2") },
			},
		],
		[
			"contacts",
			{
				id: "contacts",
				title: "",
				type: "text",
				answers: { email: { ...answer("email"), type: "text", format: "email" } },
			},
		],
	]);

	test("valid values pass", () => {
		expect(
			findInvalidAnswers(structured, [
				{ questionId: "nps", answersIds: { v: 0 } },
				{ questionId: "stars", answersIds: { v: 5 } },
				{ questionId: "rank", answersIds: { a: 2, b: 1, c: 3 } },
				{ questionId: "grid", answersIds: { r1: "yes" } },
				{ questionId: "contacts", answersIds: { email: "a@b.ru" } },
			]),
		).toEqual([]);
	});

	test("out-of-range scale and rating, a broken order, an unknown column and a bad email fail", () => {
		expect(
			findInvalidAnswers(structured, [
				{ questionId: "nps", answersIds: { v: 11 } },
				{ questionId: "stars", answersIds: { v: 0 } },
				{ questionId: "rank", answersIds: { a: 1, b: 1, c: 3 } },
				{ questionId: "grid", answersIds: { r1: "maybe" } },
				{ questionId: "contacts", answersIds: { email: "a@" } },
			]),
		).toEqual(["nps", "stars", "rank", "grid", "contacts"]);
	});

	test("a partial ranking fails", () => {
		expect(findInvalidAnswers(structured, [{ questionId: "rank", answersIds: { a: 1 } }])).toEqual(["rank"]);
	});
});

describe("behaviour settings", () => {
	const option = (id: string, extra: Partial<Question["answers"][string]> = {}) => ({
		id,
		title: id,
		type: "ranking" as const,
		correct: null,
		...extra,
	});
	const questions = new Map<string, Question>([
		[
			"top2",
			{
				id: "top2",
				title: "",
				type: "ranking",
				rankCount: 2,
				...{ minRanked: 1 },
				answers: { a: option("a"), b: option("b"), c: option("c") },
			},
		],
		[
			"grid",
			{
				id: "grid",
				title: "",
				type: "matrix",
				multiple: true,
				notApplicable: true,
				minPerRow: 1,
				maxPerRow: 2,
				columns: [
					{ id: "x", title: "X" },
					{ id: "y", title: "Y" },
					{ id: "z", title: "Z" },
				],
				answers: { r: option("r") },
			},
		],
		[
			"zip",
			{
				id: "zip",
				title: "",
				type: "text",
				answers: { v: { ...option("v"), type: "text", pattern: "\\d{6}", minLength: 6, maxLength: 6 } },
			},
		],
		[
			"nps",
			{
				id: "nps",
				title: "",
				type: "scale",
				min: 0,
				max: 10,
				answers: { s: { ...option("s"), type: "scale" }, c: { ...option("c"), type: "text", maxLength: 5 } },
			},
		],
	]);
	const invalid = (questionId: string, answersIds: Record<string, unknown>) =>
		findInvalidAnswers(questions, [{ questionId, answersIds: answersIds as never }]);

	test("ranking N of M requires exactly N positions even with a legacy minimum", () => {
		expect(invalid("top2", { b: 1 })).toEqual(["top2"]);
		expect(invalid("top2", { b: 1, a: 2 })).toEqual([]);
		expect(invalid("top2", { a: 1, b: 2, c: 3 })).toEqual(["top2"]);
		expect(invalid("top2", { a: 2 })).toEqual(["top2"]);
	});

	test("matrix with several choices checks the per-row limits and allows not applicable", () => {
		expect(invalid("grid", { r: ["x", "y"] })).toEqual([]);
		expect(invalid("grid", { r: ["n/a"] })).toEqual([]);
		expect(invalid("grid", { r: ["x", "y", "z"] })).toEqual(["grid"]);
		expect(invalid("grid", { r: "x" })).toEqual(["grid"]);
	});

	test("text checks the regex and the length", () => {
		expect(invalid("zip", { v: "123456" })).toEqual([]);
		expect(invalid("zip", { v: "12345a" })).toEqual(["zip"]);
	});
});
