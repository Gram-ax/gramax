import QuestionAnswer from "@ext/markdown/elements/answer/edit/models/answer";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import Question from "@ext/markdown/elements/question/edit/models/question";
import { Editor } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";

const TestQuestion = Question.extend({ addNodeView: () => null });
const TestAnswer = QuestionAnswer.extend({ addNodeView: () => null });

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const answer = (questionId: string, id: string) => ({
	type: "questionAnswer",
	attrs: { answerId: id, questionId, type: "radio", correct: false },
	content: [paragraph(id)],
});
const question = (id: string, answerIds: string[]) => ({
	type: "question",
	attrs: { id, type: "one" },
	content: [paragraph(`Title ${id}`), ...answerIds.map((answerId) => answer(id, answerId))],
});

const createEditor = () => {
	const element = document.createElement("div");
	document.body.append(element);
	return new Editor({
		element,
		content: { type: "doc", content: [question("q1", ["a1"]), question("q2", ["b1"])] },
		extensions: [Document, Paragraph, Text, TestQuestion, TestAnswer],
	});
};

const answersByQuestion = (editor: Editor) => {
	const counts: Record<string, number> = {};
	editor.state.doc.forEach((node) => {
		counts[node.attrs.id] = node.childCount - 1;
	});
	return counts;
};

describe("addQuestionAnswer", () => {
	test("adds the answer to the question the chain focused, not the one the cursor was in", () => {
		const editor = createEditor();
		editor.commands.setTextSelection(3);
		const secondQuestionPos = editor.state.doc.child(0).nodeSize;
		const secondQuestion = editor.state.doc.child(1);

		editor
			.chain()
			.focus(secondQuestionPos + secondQuestion.nodeSize - 1)
			.addQuestionAnswer()
			.run();

		expect(answersByQuestion(editor)).toEqual({ q1: 1, q2: 2 });
	});
});
