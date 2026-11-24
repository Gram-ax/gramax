import { isSignedInOnly } from "@ext/markdown/elements/question/logic/questionTypeTraits";
import type { QuestionType } from "@ext/markdown/elements/question/types";
import { useIsGuest } from "@ext/quiz/hooks/useIsGuest";

export const useRequiredForViewer = (required: boolean | undefined, type: QuestionType | undefined): boolean => {
	const isGuest = useIsGuest();
	return !!required && !(isGuest && type && isSignedInOnly(type));
};
