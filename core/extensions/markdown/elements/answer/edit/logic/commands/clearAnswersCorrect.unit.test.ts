import QuestionAnswer from "@ext/markdown/elements/answer/edit/models/answer";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import Question from "@ext/markdown/elements/question/edit/models/question";
import type { QuizCorrect } from "@ext/markdown/elements/question/types";
import { Editor } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { UndoRedo } from "@tiptap/extensions";
import { undoDepth } from "@tiptap/pm/history";

const TestQuestion = Question.extend({ addNodeView: () => null });
const TestAnswer = QuestionAnswer.extend({ addNodeView: () => null });

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const answer = (questionId: string, id: string, type: string, correct: QuizCorrect) => ({
	type: "questionAnswer",
	attrs: { answerId: id, questionId, type, correct },
	content: [paragraph(id)],
});
const question = (id: string, type: string, answers: ReturnType<typeof answer>[]) => ({
	type: "question",
	attrs: { id, type },
	content: [paragraph(`Title ${id}`), ...answers],
});

const createEditor = () => {
	const element = document.createElement("div");
	document.body.append(element);
	const editor = new Editor({
		element,
		content: {
			type: "doc",
			content: [
				question("q1", "one", [answer("q1", "a1", "radio", false), answer("q1", "a2", "radio", true)]),
				question("q2", "many", [answer("q2", "b1", "checkbox", true), answer("q2", "b2", "checkbox", true)]),
				question("q3", "select", [answer("q3", "c1", "radio", null), answer("q3", "c2", "radio", null)]),
			],
		},
		extensions: [Document, Paragraph, Text, TestQuestion, TestAnswer, UndoRedo],
	});
	editor.commands.setTextSelection(3);
	return editor;
};

const corrects = (editor: Editor) => {
	const values: QuizCorrect[] = [];
	editor.state.doc.descendants((node) => {
		if (node.type.name === "questionAnswer") values.push(node.attrs.correct);
	});
	return values;
};

describe("clearAnswersCorrect", () => {
	test("clears every correct mark in the article in one transaction", () => {
		const editor = createEditor();
		let transactions = 0;
		editor.on("transaction", () => transactions++);

		expect(editor.commands.clearAnswersCorrect()).toBe(true);

		expect(corrects(editor)).toEqual([null, null, null, null, null, null]);
		expect(transactions).toBe(1);
		editor.destroy();
	});

	test("one undo brings every mark back", () => {
		const editor = createEditor();
		const before = corrects(editor);
		const depth = undoDepth(editor.state);

		editor.commands.clearAnswersCorrect();
		expect(undoDepth(editor.state)).toBe(depth + 1);

		editor.commands.undo();
		expect(corrects(editor)).toEqual(before);
		editor.destroy();
	});

	test("an article without marks is left untouched", () => {
		const editor = createEditor();
		editor.commands.clearAnswersCorrect();
		const depth = undoDepth(editor.state);

		expect(editor.commands.clearAnswersCorrect()).toBe(false);
		expect(undoDepth(editor.state)).toBe(depth);
		editor.destroy();
	});
});
