import { useQuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { isAnswerable } from "@ext/quiz/logic/visibility";

/** A blocked question has nothing to answer yet, so the reader does not see it at all. */
export const useQuestionVisible = (questionId: string) =>
	useQuestionsStore((store) => !(questionId in store.questions) || isAnswerable(store.visibility, questionId));

export const useAnswerVisible = (questionId: string, answerId: string) =>
	useQuestionsStore((store) => {
		const question = store.questions[questionId];
		if (!question || !(answerId in question.answers)) return true;
		return store.visibility.answers.has(answerId);
	});
