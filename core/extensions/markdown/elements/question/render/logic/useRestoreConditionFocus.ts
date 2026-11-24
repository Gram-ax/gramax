import { useQuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { useCallback } from "react";

const FOCUSABLE = 'input:checked, input, button, select, textarea, [tabindex]:not([tabindex="-1"])';

const focusQuestionControl = (questionId: string) => {
	const question = document.querySelector(`[data-question-id="${CSS.escape(questionId)}"]`);
	const control = question?.querySelector<HTMLElement>(FOCUSABLE);
	control?.focus({ preventScroll: true });
};

/** Focus goes back to the answer whose change hid the focused element. */
export const useRestoreConditionFocus = () => {
	const lastChangedQuestionId = useQuestionsStore((store) => store.lastChangedQuestionId);
	return useCallback(() => {
		if (lastChangedQuestionId) focusQuestionControl(lastChangedQuestionId);
	}, [lastChangedQuestionId]);
};

/** Visibility changes animate only once the reader has answered something; loading and restoring apply at once. */
export const useAnimateConditions = () => useQuestionsStore((store) => store.lastChangedQuestionId !== null);
