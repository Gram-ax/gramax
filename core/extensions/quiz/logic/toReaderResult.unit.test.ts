import type { QuizResult } from "@ext/quiz/models/types";
import { toReaderResult } from "./toReaderResult";

const results: QuizResult = {
	passed: false,
	countOfCorrectAnswers: 1,
	questions: [{ questionId: "q1", isCorrect: false, correctAnswersIds: ["a1"] }],
};
const selected = [{ questionId: "q1", answersIds: { a2: true } }];

describe("toReaderResult", () => {
	test("a survey reader gets no scoring even when stale correct marks were scored", () => {
		expect(toReaderResult(results, { mode: "survey" }, selected)).toEqual({
			passed: null,
			questions: [],
			selectedAnswers: selected,
		});
	});

	test.each([
		["with a pass threshold", { countOfCorrectAnswers: 1 }],
		["without a threshold", undefined],
	])("a test %s exposes the score and per-question results", (_, quiz) => {
		expect(toReaderResult(results, quiz, selected)).toEqual({
			passed: false,
			countOfCorrectAnswers: 1,
			questions: results.questions,
			selectedAnswers: selected,
		});
	});
});
