import { useQuizAttemptState } from "@ext/quiz/attempts/QuizAttemptProvider";
import { useQuizLimits } from "@ext/quiz/hooks/useQuizLimits";

export const useQuizQuestionsLocked = () => {
	const { restricted } = useQuizLimits();
	return useQuizAttemptState(
		(state) => state.phase === "loading" || (restricted && state.phase !== "active" && state.phase !== "finished"),
	);
};
