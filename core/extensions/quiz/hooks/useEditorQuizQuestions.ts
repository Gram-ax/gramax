import { useEditorStore } from "@core-ui/stores/EditorStore";
import {
	collectEditorQuestions,
	type EditorQuizQuestion,
	isSameQuestionList,
	touchesQuestions,
} from "@ext/quiz/logic/collectEditorQuestions";
import type { Transaction } from "@tiptap/pm/state";
import { useEffect, useState } from "react";
import { useIsQuizEditable } from "./useIsQuizEditable";

const NO_QUESTIONS: EditorQuizQuestion[] = [];

export const useEditorQuizQuestions = (): EditorQuizQuestion[] => {
	const editable = useIsQuizEditable();
	const editor = useEditorStore((state) => state.editor);
	const [questions, setQuestions] = useState(NO_QUESTIONS);

	useEffect(() => {
		if (!editable || !editor || editor.isDestroyed) {
			setQuestions(NO_QUESTIONS);
			return;
		}

		let frame = 0;
		const scan = () => {
			frame = 0;
			if (editor.isDestroyed) return;
			const next = collectEditorQuestions(editor.state.doc);
			setQuestions((previous) => (isSameQuestionList(previous, next) ? previous : next));
		};
		const scheduleScan = () => {
			if (!frame) frame = requestAnimationFrame(scan);
		};

		const onTransaction = ({ transaction }: { transaction: Transaction }) => {
			if (transaction.docChanged && touchesQuestions(transaction)) scheduleScan();
		};

		scan();
		editor.on("transaction", onTransaction);
		return () => {
			editor.off("transaction", onTransaction);
			cancelAnimationFrame(frame);
		};
	}, [editable, editor]);

	return questions;
};
