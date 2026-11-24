import type { QuestionSettingsPatch } from "@ext/markdown/elements/question/edit/logic/commands/setQuestionSettings";
import type { QuestionInputEditorProps } from "./types";

export const useQuestionSettingsUpdate =
	({ editor, getPos }: QuestionInputEditorProps) =>
	(patch: QuestionSettingsPatch) => {
		if (!editor || editor.isDestroyed) return;
		editor.chain().setQuestionSettings(patch, getPos()).run();
	};
