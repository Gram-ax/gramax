import type { Question } from "@ext/markdown/elements/question/types";
import type { QuizSavedAnswer, QuizSettings, StoredQuizResult } from "@ext/quiz/models/types";
import { getQuizResult } from "./getQuizResult";
import { restrictToVisible } from "./restrictToVisible";
import { toReaderResult } from "./toReaderResult";

export const toSavedReaderResult = (
	questions: ReadonlyMap<string, Question>,
	settings: QuizSettings | undefined,
	saved: QuizSavedAnswer,
	attemptsLeft: number | null,
): StoredQuizResult => {
	const visible = restrictToVisible(questions, saved.answers);
	const details = toReaderResult(
		getQuizResult(visible.questions, visible.answers, settings),
		settings,
		saved.answers,
	);
	return {
		...details,
		passed: saved.successful,
		countOfCorrectAnswers: saved.score ?? undefined,
		score: saved.score,
		timedOut: saved.timedOut,
		startedAt: saved.startedAt,
		submittedAt: saved.submittedAt,
		attemptsLeft,
	};
};
