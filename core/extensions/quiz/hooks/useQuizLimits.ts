import ArticlePropsService from "@core-ui/ContextServices/ArticleProps";
import { useQuizAttemptState } from "@ext/quiz/attempts/QuizAttemptProvider";

export interface QuizLimits {
	timed: boolean;
	restricted: boolean;
}

export const useQuizLimits = (): QuizLimits => {
	const settings = ArticlePropsService.value?.quiz;
	const hasAttempt = useQuizAttemptState((state) => !!state.attempt);
	const timed = hasAttempt || !!settings?.timeLimit;
	return { timed, restricted: timed || !!settings?.maxAttempts };
};
