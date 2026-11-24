import t from "@ext/localization/locale/translate";
import { useQuizSubmit } from "@ext/quiz/hooks/useQuizSubmit";
import { Button } from "@ui-kit/Button";

export const QuizSubmitButton = () => {
	const { submit } = useQuizSubmit();

	return (
		<Button onClick={submit} size="sm" startIcon="send">
			{t("quiz.footer.send")}
		</Button>
	);
};
