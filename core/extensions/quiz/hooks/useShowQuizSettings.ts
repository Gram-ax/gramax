import Workspace from "@core-ui/ContextServices/Workspace";
import { getEditorStore } from "@core-ui/stores/EditorStore";
import { isQuizArticle } from "@ext/quiz/logic/getQuizBlocksCount";
import { useMemo } from "react";

const isEditorQuizArticle = () => {
	const editor = getEditorStore().editor;
	if (!editor || editor.isDestroyed) return false;
	return isQuizArticle(editor.getJSON());
};

export const useShowQuizSettings = (isCurrentItem: boolean) => {
	const enterprise = Workspace.current().enterprise;
	const isQuiz = useMemo(isEditorQuizArticle, []);
	return !!enterprise?.gesUrl && !!enterprise.modules?.quiz && isCurrentItem && isQuiz;
};
