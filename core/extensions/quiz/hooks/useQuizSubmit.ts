import { QuestionsContext, useQuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import {
	inDocumentOrder,
	type QuestionsStore,
	useCheckAnswers,
} from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { useIsGuest } from "@ext/quiz/hooks/useIsGuest";
import { optionalForGuest } from "@ext/quiz/logic/guestQuestions";
import { getUnansweredRequired, isAnswerable, toConditionalQuestions } from "@ext/quiz/logic/visibility";
import { useCallback, useContext } from "react";

const getSubmissionBlockers = (store: QuestionsStore, isGuest: boolean) => {
	const questions = inDocumentOrder(store.questions);
	const required = questions.map((question) => ({ ...question, required: question.isRequired }));
	return {
		unanswered: getUnansweredRequired(
			toConditionalQuestions(isGuest ? required.map(optionalForGuest) : required),
			Object.fromEntries(questions.map((question) => [question.id, question.selectedAnswers])),
			store.visibility,
		),
		invalid: questions
			.filter((question) => store.invalidInputs[question.id] && isAnswerable(store.visibility, question.id))
			.map((question) => question.id),
	};
};

export const useQuizSubmit = () => {
	const isGuest = useIsGuest();
	const questions = useContext(QuestionsContext);
	const { unanswered, invalid } = useQuestionsStore(
		(store) => getSubmissionBlockers(store, isGuest),
		(a, b) => a.unanswered.join() === b.unanswered.join() && a.invalid.join() === b.invalid.join(),
	);
	const checkAnswers = useCheckAnswers();

	const submit = useCallback(() => {
		const state = questions.getState();
		const blockers = getSubmissionBlockers(state, isGuest);
		const blocking = blockers.invalid[0] ?? blockers.unanswered[0];
		if (!blocking) return void checkAnswers();

		document
			.querySelector(`[data-question-id="${CSS.escape(blocking)}"]`)
			?.scrollIntoView({ behavior: "smooth", block: "center" });
		state.setFocusedQuestion(blocking, "error");
	}, [questions, isGuest, checkAnswers]);

	return { submit, unanswered, invalid };
};
