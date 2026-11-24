import { useQuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { inDocumentOrder, useCheckAnswers } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { useIsGuest } from "@ext/quiz/hooks/useIsGuest";
import { optionalForGuest } from "@ext/quiz/logic/guestQuestions";
import { getUnansweredRequired, isAnswerable, toConditionalQuestions } from "@ext/quiz/logic/visibility";
import { useCallback } from "react";

export const useQuizSubmit = () => {
	const isGuest = useIsGuest();
	const { setFocusedQuestion, unanswered, invalid } = useQuestionsStore(
		(store) => {
			const questions = inDocumentOrder(store.questions);
			const required = questions.map((question) => ({ ...question, required: question.isRequired }));
			return {
				setFocusedQuestion: store.setFocusedQuestion,
				unanswered: getUnansweredRequired(
					toConditionalQuestions(isGuest ? required.map(optionalForGuest) : required),
					Object.fromEntries(questions.map((question) => [question.id, question.selectedAnswers])),
					store.visibility,
				),
				invalid: questions
					.filter(
						(question) => store.invalidInputs[question.id] && isAnswerable(store.visibility, question.id),
					)
					.map((question) => question.id),
			};
		},
		(a, b) => a.unanswered.join() === b.unanswered.join() && a.invalid.join() === b.invalid.join(),
	);
	const checkAnswers = useCheckAnswers();

	const submit = useCallback(() => {
		const blocking = invalid[0] ?? unanswered[0];
		if (!blocking) return void checkAnswers();

		document
			.querySelector(`[data-question-id="${CSS.escape(blocking)}"]`)
			?.scrollIntoView({ behavior: "smooth", block: "center" });
		setFocusedQuestion(blocking, "error");
	}, [invalid, unanswered, checkAnswers, setFocusedQuestion]);

	return { submit, unanswered, invalid };
};
