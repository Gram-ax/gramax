import type { CheckAnswer } from "@ext/markdown/elements/answer/types";
import { isSurvey } from "@ext/quiz/models/quizMode";
import type { QuizResult, QuizSettings, StoredQuizResult } from "@ext/quiz/models/types";

export const toReaderResult = (
	results: QuizResult,
	quiz: QuizSettings | undefined,
	selectedAnswers: CheckAnswer[],
): StoredQuizResult => {
	if (isSurvey(quiz)) return { passed: null, questions: [], selectedAnswers };

	return {
		passed: results.passed,
		countOfCorrectAnswers: results.countOfCorrectAnswers,
		questions: results.questions,
		selectedAnswers,
	};
};
