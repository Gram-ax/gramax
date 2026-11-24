import type { CheckAnswer } from "@ext/markdown/elements/answer/types";
import type { Question } from "@ext/markdown/elements/question/types";
import { isAnswersCorrect } from "@ext/quiz/logic/isAnswersCorrect";
import type { QuizResult, QuizSettings } from "@ext/quiz/models/types";

// GES scores answers with its own copy in services/core/Logic/Quiz/getQuizResult.ts — keep both in sync.
export const getQuizResult = (
	questions: ReadonlyMap<string, Question>,
	answers: readonly CheckAnswer[],
	options?: QuizSettings,
): QuizResult => {
	const results: QuizResult = {
		passed: false,
		questions: isAnswersCorrect(questions, answers, {
			includeCorrectAnswersIds: options?.showAnswers,
		}),
	};

	const scored = results.questions.filter((question) => question.isCorrect !== null);
	const countOfCorrectAnswers = scored.filter((question) => question.isCorrect).length;
	results.countOfCorrectAnswers = countOfCorrectAnswers;

	if (!scored.length) {
		results.passed = null;
		return results;
	}

	if (options?.countOfCorrectAnswers) results.passed = countOfCorrectAnswers >= options.countOfCorrectAnswers;
	else results.passed = scored.every((result) => result.isCorrect);

	return results;
};
