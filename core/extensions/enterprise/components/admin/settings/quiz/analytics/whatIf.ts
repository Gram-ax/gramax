import type { QuizStoredQuestion } from "../types/QuizComponentTypes";
import type { FormAnswer, FormData, KeyOverride } from "./types";

const keyApplies = (questions: QuizStoredQuestion[], override: KeyOverride): boolean => {
	const question = questions.find((item) => item.id === override.questionId);
	if (!question) return false;
	const ids = new Set(question.answers.map((item) => item.id));
	return override.answerIds.every((id) => ids.has(id));
};

export const appliesTo = (data: FormData, answer: FormAnswer, override: KeyOverride): boolean =>
	keyApplies(data.versions[answer.version].questions, override);
