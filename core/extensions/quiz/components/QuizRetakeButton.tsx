import ArticlePropsService from "@core-ui/ContextServices/ArticleProps";
import t from "@ext/localization/locale/translate";
import { useQuizAttempt, useQuizAttemptState } from "@ext/quiz/attempts/QuizAttemptProvider";
import { Button } from "@ui-kit/Button";

export const QuizRetakeButton = () => {
	const canRetake = !!ArticlePropsService.value?.quiz?.canRetake;
	const session = useQuizAttempt();
	const attemptsLeft = useQuizAttemptState((state) => state.attemptsLeft);
	if (!canRetake || attemptsLeft === 0) return null;

	return (
		<Button onClick={session.retake} size="sm" startIcon="rotate-ccw">
			{t("quiz.footer.retake")}
		</Button>
	);
};
