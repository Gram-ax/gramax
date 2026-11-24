import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { getEditorStore } from "@core-ui/stores/EditorStore";
import { isSurvey } from "@ext/quiz/models/quizMode";
import type { QuizSettings } from "@ext/quiz/models/types";
import { useCallback } from "react";

const clearCorrectAnswers = () => {
	const editor = getEditorStore().editor;
	if (!editor || editor.isDestroyed) return;
	editor.commands.clearAnswersCorrect();
};

export const useApplyQuizSettings = () => {
	const quiz = useArticlePropsStore((store) => store.data.quiz);
	const updateArticleProps = useArticlePropsStore((store) => store.update);

	return useCallback(
		(next: QuizSettings | undefined) => {
			if (!isSurvey(quiz) && isSurvey(next)) clearCorrectAnswers();
			updateArticleProps({ quiz: next });
		},
		[quiz, updateArticleProps],
	);
};
