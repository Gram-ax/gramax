import { editName as questionEditName } from "@ext/markdown/elements/question/consts";
import type { Node } from "@tiptap/pm/model";
import { type Editor, useEditorState } from "@tiptap/react";

interface AnswerPlace {
	answerNumber: number;
}

export const findParentQuestion = (
	editor: Editor,
	pos: number | undefined,
): { question: Node; place: AnswerPlace } | null => {
	if (pos === undefined || pos > editor.state.doc.content.size) return null;
	const resolved = editor.state.doc.resolve(pos);
	for (let depth = resolved.depth; depth >= 0; depth--) {
		const question = resolved.node(depth);
		if (question.type.name !== questionEditName) continue;
		const start = resolved.start(depth);
		let seen = 0;
		let answerNumber = 0;
		question.forEach((child, offset) => {
			if (child.type.name !== "questionAnswer") return;
			seen++;
			if (start + offset === pos) answerNumber = seen;
		});
		return { question, place: { answerNumber } };
	}
	return null;
};

export const useParentQuestion = <T>(
	editor: Editor,
	getPos: () => number | undefined,
	select: (question: Node, place: AnswerPlace) => T,
) =>
	useEditorState({
		editor,
		selector: ({ editor: current }) => {
			if (!current || current.isDestroyed) return null;
			const found = findParentQuestion(current, getPos());
			return found ? select(found.question, found.place) : null;
		},
	});
