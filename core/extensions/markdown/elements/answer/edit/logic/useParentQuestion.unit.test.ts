import QuestionAnswer from "@ext/markdown/elements/answer/edit/models/answer";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import Question from "@ext/markdown/elements/question/edit/models/question";
import { Editor } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { findParentQuestion } from "./useParentQuestion";

const TestQuestion = Question.extend({ addNodeView: () => null });
const TestAnswer = QuestionAnswer.extend({ addNodeView: () => null });

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const answer = (id: string) => ({
	type: "questionAnswer",
	attrs: { answerId: id, questionId: "q", type: "ranking" },
	content: [paragraph(id)],
});

test("numbers an answer by its place among answers, after edits to its text too", () => {
	const editor = new Editor({
		element: document.createElement("div"),
		content: {
			type: "doc",
			content: [
				{
					type: "question",
					attrs: { id: "q", type: "ranking" },
					content: [paragraph("Title"), answer("a"), answer("b"), answer("c")],
				},
			],
		},
		extensions: [Document, Paragraph, Text, TestQuestion, TestAnswer],
	});
	const answerPositions = () => {
		const positions: number[] = [];
		editor.state.doc.descendants((node, pos) => {
			if (node.type.name === "questionAnswer") positions.push(pos);
		});
		return positions;
	};

	expect(answerPositions().map((pos) => findParentQuestion(editor, pos).place.answerNumber)).toEqual([1, 2, 3]);
	editor.commands.insertContentAt(answerPositions()[0] + 2, "new ");
	expect(answerPositions().map((pos) => findParentQuestion(editor, pos).place.answerNumber)).toEqual([1, 2, 3]);
	editor.destroy();
});
