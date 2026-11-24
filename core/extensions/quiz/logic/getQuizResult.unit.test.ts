import type { Question } from "@ext/markdown/elements/question/types";
import { getQuizResult } from "./getQuizResult";

const question = (id: string, correct: string): Question => ({
	id,
	title: id,
	type: "one",
	answers: {
		[correct]: { id: correct, title: correct, type: "radio", correct: true },
		[`${id}-wrong`]: { id: `${id}-wrong`, title: `${id}-wrong`, type: "radio", correct: false },
	},
});

const questions = new Map([
	["q1", question("q1", "a1")],
	["q2", question("q2", "a2")],
	["q3", question("q3", "a3")],
]);

const answered = (...correctIds: string[]) =>
	["q1", "q2", "q3"].map((questionId, index) => ({
		questionId,
		answersIds: { [correctIds[index] ?? `${questionId}-wrong`]: true },
	}));

describe("getQuizResult", () => {
	it("passes on reaching the threshold", () => {
		const result = getQuizResult(questions, answered("a1", "a2"), { countOfCorrectAnswers: 2 });
		expect(result.passed).toBe(true);
		expect(result.countOfCorrectAnswers).toBe(2);
	});

	it("fails below the threshold", () => {
		expect(getQuizResult(questions, answered("a1", "a2"), { countOfCorrectAnswers: 3 }).passed).toBe(false);
	});

	it("requires every answer to be correct without a threshold", () => {
		expect(getQuizResult(questions, answered("a1", "a2", "a3")).passed).toBe(true);
		expect(getQuizResult(questions, answered("a1", "a2")).passed).toBe(false);
	});

	it("fails a test answered entirely wrong instead of leaving it unscored", () => {
		const result = getQuizResult(questions, answered());
		expect(result.passed).toBe(false);
		expect(result.countOfCorrectAnswers).toBe(0);
		expect(getQuizResult(questions, answered(), { countOfCorrectAnswers: 1 }).passed).toBe(false);
	});

	it("does not let unscored questions block a pass", () => {
		const withText = new Map<string, Question>([
			...questions,
			[
				"comment",
				{
					id: "comment",
					title: "comment",
					type: "text",
					answers: { t: { id: "t", title: "", type: "text", correct: null } },
				},
			],
		]);
		const answers = [...answered("a1", "a2", "a3"), { questionId: "comment", answersIds: { t: "ok" } }];
		expect(getQuizResult(withText, answers).passed).toBe(true);
	});

	it("leaves a quiz without correct marks unscored", () => {
		const survey = new Map<string, Question>([
			[
				"s1",
				{
					id: "s1",
					title: "s1",
					type: "one",
					answers: { yes: { id: "yes", title: "yes", type: "radio", correct: null } },
				},
			],
		]);
		const result = getQuizResult(survey, [{ questionId: "s1", answersIds: { yes: true } }], {
			countOfCorrectAnswers: 1,
		});
		expect(result.passed).toBeNull();
		expect(result.countOfCorrectAnswers).toBe(0);
	});

	it("reveals the correct answers only when asked", () => {
		const answers = answered("a1", "a2", "a3");
		expect(getQuizResult(questions, answers).questions[0].correctAnswersIds).toBeUndefined();
		expect(getQuizResult(questions, answers, { showAnswers: true }).questions[0].correctAnswersIds).toEqual(["a1"]);
	});
});
