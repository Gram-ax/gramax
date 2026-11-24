import type { AnswerType, AnswerValueType } from "@ext/markdown/elements/answer/types";
import type { Question, QuestionType } from "@ext/markdown/elements/question/types";
import { isAnswersCorrect } from "./isAnswersCorrect";

describe("isAnswersCorrect", () => {
	it("should return true if all answers are correct", () => {
		const questions = new Map<string, Question>();
		questions.set("q1", {
			id: "q1",
			title: "Question 1",
			type: "one",
			answers: {
				a1: { id: "a1", type: "radio", correct: true, title: "Answer 1" },
				a2: { id: "a2", type: "radio", correct: false, title: "Answer 2" },
			},
		});

		const answers = [{ questionId: "q1", answersIds: { a1: true } }];
		const results = isAnswersCorrect(questions, answers);

		expect(results).toEqual([{ questionId: "q1", isCorrect: true }]);
	});

	it("should return false if there are incorrect answers", () => {
		const questions = new Map<string, Question>();
		questions.set("q1", {
			id: "q1",
			title: "Question 1",
			type: "one",
			answers: {
				a1: { id: "a1", type: "radio", correct: true, title: "Answer 1" },
				a2: { id: "a2", type: "radio", correct: false, title: "Answer 2" },
			},
		});

		const answers = [{ questionId: "q1", answersIds: { a2: true } }];
		const results = isAnswersCorrect(questions, answers);

		expect(results).toEqual([{ questionId: "q1", isCorrect: false }]);
	});

	it("should return false if the question is not found", () => {
		const questions = new Map<string, Question>();
		const answers = [{ questionId: "nonExistent", answersIds: { a1: true } }];
		const results = isAnswersCorrect(questions, answers);

		expect(results).toEqual([{ questionId: "nonExistent", isCorrect: false }]);
	});

	it("should correctly handle multiple choice", () => {
		const questions = new Map<string, Question>();
		questions.set("q1", {
			id: "q1",
			title: "Question 1",
			type: "many",
			answers: {
				a1: { id: "a1", type: "checkbox", correct: true, title: "Answer 1" },
				a2: { id: "a2", type: "checkbox", correct: true, title: "Answer 2" },
				a3: { id: "a3", type: "checkbox", correct: false, title: "Answer 3" },
			},
		});

		const answers = [{ questionId: "q1", answersIds: { a1: true, a2: true } }];
		const results = isAnswersCorrect(questions, answers);

		expect(results).toEqual([{ questionId: "q1", isCorrect: true }]);
	});

	it("should return false for multiple choice if not all correct answers are selected", () => {
		const questions = new Map<string, Question>();
		questions.set("q1", {
			id: "q1",
			title: "Question 1",
			type: "many",
			answers: {
				a1: { id: "a1", type: "checkbox", correct: true, title: "Answer 1" },
				a2: { id: "a2", type: "checkbox", correct: true, title: "Answer 2" },
				a3: { id: "a3", type: "checkbox", correct: false, title: "Answer 3" },
			},
		});

		const answers = [{ questionId: "q1", answersIds: { a1: true } }];
		const results = isAnswersCorrect(questions, answers);

		expect(results).toEqual([{ questionId: "q1", isCorrect: false }]);
	});

	it("should return false for multiple choice if incorrect answers are selected", () => {
		const questions = new Map<string, Question>();
		questions.set("q1", {
			id: "q1",
			title: "Question 1",
			type: "many",
			answers: {
				a1: { id: "a1", type: "checkbox", correct: true, title: "Answer 1" },
				a2: { id: "a2", type: "checkbox", correct: true, title: "Answer 2" },
				a3: { id: "a3", type: "checkbox", correct: false, title: "Answer 3" },
			},
		});

		const answers = [{ questionId: "q1", answersIds: { a1: true, a3: true } }];
		const results = isAnswersCorrect(questions, answers);

		expect(results).toEqual([{ questionId: "q1", isCorrect: false }]);
	});

	it("should include correct answers ids if the option is true", () => {
		const questions = new Map<string, Question>();
		questions.set("q1", {
			id: "q1",
			title: "Question 1",
			type: "one",
			answers: { a1: { id: "a1", type: "radio", correct: true, title: "Answer 1" } },
		});

		const answers = [{ questionId: "q1", answersIds: { a1: true } }];
		const results = isAnswersCorrect(questions, answers, { includeCorrectAnswersIds: true });

		expect(results).toEqual([{ questionId: "q1", isCorrect: true, correctAnswersIds: ["a1"] }]);
	});

	it("should return null for questions without correct answers", () => {
		const questions = new Map<string, Question>();
		questions.set("q1", {
			id: "q1",
			title: "Question 1",
			type: "one",
			answers: {
				a1: { id: "a1", type: "radio", correct: null, title: "Answer 1" },
				a2: { id: "a2", type: "radio", correct: null, title: "Answer 2" },
				a3: { id: "a3", type: "radio", correct: null, title: "Answer 3" },
			},
		});

		const answers = [{ questionId: "q1", answersIds: { a1: true } }];
		const results = isAnswersCorrect(questions, answers);

		expect(results).toEqual([{ questionId: "q1", isCorrect: null }]);
	});

	it("should return null for text questions", () => {
		const questions = new Map<string, Question>();
		questions.set("q1", {
			id: "q1",
			title: "Question 1",
			type: "text",
			answers: {},
		});

		const answers = [{ questionId: "q1", answersIds: { a1: "some text" } }];
		const results = isAnswersCorrect(questions, answers);

		expect(results).toEqual([{ questionId: "q1", isCorrect: null }]);
	});

	describe("select (list) questions", () => {
		const select = (multiple: boolean): Map<string, Question> => {
			const type = multiple ? "checkbox" : "radio";
			return new Map([
				[
					"q1",
					{
						id: "q1",
						title: "List",
						type: "select",
						multiple,
						answers: {
							a1: { id: "a1", type, correct: true, title: "Answer 1" },
							a2: { id: "a2", type, correct: multiple, title: "Answer 2" },
							a3: { id: "a3", type, correct: false, title: "Answer 3" },
						},
					},
				],
			]);
		};

		it("single: the correct option is true, another option is false", () => {
			expect(isAnswersCorrect(select(false), [{ questionId: "q1", answersIds: { a1: true } }])).toEqual([
				{ questionId: "q1", isCorrect: true },
			]);
			expect(isAnswersCorrect(select(false), [{ questionId: "q1", answersIds: { a3: true } }])).toEqual([
				{ questionId: "q1", isCorrect: false },
			]);
		});

		it("multiple: the exact set is true, a partial set is false", () => {
			expect(isAnswersCorrect(select(true), [{ questionId: "q1", answersIds: { a1: true, a2: true } }])).toEqual([
				{ questionId: "q1", isCorrect: true },
			]);
			expect(isAnswersCorrect(select(true), [{ questionId: "q1", answersIds: { a1: true } }])).toEqual([
				{ questionId: "q1", isCorrect: false },
			]);
		});
	});

	it.each<[QuestionType, AnswerType, AnswerValueType<AnswerType>]>([
		["date", "date", "2026-10-09"],
		["user", "user", [{ email: "i@test.com", name: "Ivan" }]],
	])("should return null for %s questions", (type, answerType, value) => {
		const questions = new Map<string, Question>([
			[
				"q1",
				{
					id: "q1",
					title: "Question 1",
					type,
					answers: { a1: { id: "a1", type: answerType, correct: null, title: "" } },
				},
			],
		]);

		const results = isAnswersCorrect(questions, [{ questionId: "q1", answersIds: { a1: value } }]);

		expect(results).toEqual([{ questionId: "q1", isCorrect: null }]);
	});
});

describe("isAnswersCorrect for number and slider", () => {
	const numeric = (type: "number" | "slider", correct: { correctValue?: number; tolerance?: number }) =>
		new Map([
			[
				"q",
				{
					id: "q",
					title: "q",
					type,
					...correct,
					answers: { v: { id: "v", title: "", type, correct: null } },
				},
			],
		]);

	test("scores the value against the correct one with tolerance", () => {
		const questions = numeric("slider", { correctValue: 10, tolerance: 2 });
		expect(isAnswersCorrect(questions, [{ questionId: "q", answersIds: { v: 12 } }])[0].isCorrect).toBe(true);
		expect(isAnswersCorrect(questions, [{ questionId: "q", answersIds: { v: 13 } }])[0].isCorrect).toBe(false);
	});

	test("a question without a correct value is not scored", () => {
		const questions = numeric("number", {});
		expect(isAnswersCorrect(questions, [{ questionId: "q", answersIds: { v: 12 } }])[0].isCorrect).toBeNull();
	});

	test("an unanswered scored question is wrong", () => {
		const questions = numeric("number", { correctValue: 90 });
		expect(isAnswersCorrect(questions, [{ questionId: "q", answersIds: {} }])[0].isCorrect).toBe(false);
	});

	test("gives the correct value only when answers are shown", () => {
		const questions = numeric("number", { correctValue: 90 });
		const answers = [{ questionId: "q", answersIds: { v: 60 } }];
		expect(isAnswersCorrect(questions, answers)[0].correctValue).toBeUndefined();
		expect(isAnswersCorrect(questions, answers, { includeCorrectAnswersIds: true })[0].correctValue).toBe(90);
	});
});

describe("isAnswersCorrect for scale, rating, ranking and matrix", () => {
	const answer = (id: string, extra: Partial<Question["answers"][string]> = {}) => ({
		id,
		title: id,
		type: "ranking" as const,
		correct: null,
		...extra,
	});
	const question = (type: QuestionType, extra: Partial<Question>): Map<string, Question> =>
		new Map([["q", { id: "q", title: "q", type, answers: {}, ...extra }]]);
	const score = (questions: Map<string, Question>, answersIds: Record<string, unknown>) =>
		isAnswersCorrect(questions, [{ questionId: "q", answersIds: answersIds as never }], {
			includeCorrectAnswersIds: true,
		})[0];

	test("scale counts only the marked value", () => {
		const questions = question("scale", { correctValue: 10 });
		expect(score(questions, { v: 10 }).isCorrect).toBe(true);
		expect(score(questions, { v: 9 }).isCorrect).toBe(false);
	});

	test("rating counts an exact value or a range, and is not scored without a correct value", () => {
		expect(score(question("rating", { correctValue: 4 }), { v: 4 }).isCorrect).toBe(true);
		expect(score(question("rating", { correctValue: 4, correctMax: 5 }), { v: 5 }).isCorrect).toBe(true);
		expect(score(question("rating", { correctValue: 4, correctMax: 5 }), { v: 3.5 }).isCorrect).toBe(false);
		expect(score(question("rating", {}), { v: 5 }).isCorrect).toBeNull();
	});

	test("ranking counts only the full order", () => {
		const questions = question("ranking", {
			answers: { a: answer("a", { correctPosition: 1 }), b: answer("b", { correctPosition: 2 }) },
		});
		expect(score(questions, { a: 1, b: 2 })).toMatchObject({ isCorrect: true, correctValues: { a: 1, b: 2 } });
		expect(score(questions, { a: 2, b: 1 }).isCorrect).toBe(false);
	});

	test("ranking of the top N counts only the marked options in place and nothing else placed", () => {
		const topOne = question("ranking", { answers: { a: answer("a", { correctPosition: 1 }), b: answer("b") } });
		expect(score(topOne, { a: 1 }).isCorrect).toBe(true);
		expect(score(topOne, { a: 1, b: 2 }).isCorrect).toBe(false);
	});

	test("ranking with repeated positions is not scored", () => {
		const repeated = question("ranking", {
			answers: { a: answer("a", { correctPosition: 1 }), b: answer("b", { correctPosition: 1 }) },
		});
		expect(score(repeated, { a: 1, b: 2 }).isCorrect).toBeNull();
	});

	test("matrix with several choices compares the sets of columns", () => {
		const questions = question("matrix", {
			multiple: true,
			answers: { r1: answer("r1", { correctColumn: "a,b" }) },
		});
		expect(score(questions, { r1: ["b", "a"] }).isCorrect).toBe(true);
		expect(score(questions, { r1: ["a"] }).isCorrect).toBe(false);
	});

	test("matrix counts only when every row is right, and needs every row marked", () => {
		const questions = question("matrix", {
			answers: { r1: answer("r1", { correctColumn: "yes" }), r2: answer("r2", { correctColumn: "no" }) },
		});
		expect(score(questions, { r1: "yes", r2: "no" }).isCorrect).toBe(true);
		expect(score(questions, { r1: "yes", r2: "yes" }).isCorrect).toBe(false);
		const unmarked = question("matrix", {
			answers: { r1: answer("r1", { correctColumn: "yes" }), r2: answer("r2") },
		});
		expect(score(unmarked, { r1: "yes" }).isCorrect).toBeNull();
	});
});
