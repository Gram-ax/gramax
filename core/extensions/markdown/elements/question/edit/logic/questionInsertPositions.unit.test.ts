import QuestionAnswer from "@ext/markdown/elements/answer/edit/models/answer";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import Question from "@ext/markdown/elements/question/edit/models/question";
import { Editor } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { findQuestionInsertPositions } from "./questionInsertPositions";

const TestQuestion = Question.extend({ addNodeView: () => null, addDecorations: () => null });
const TestAnswer = QuestionAnswer.extend({ addNodeView: () => null });

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const question = (id: string) => ({
	type: "question",
	attrs: { id, type: "one" },
	content: [
		paragraph(id),
		{
			type: "questionAnswer",
			attrs: { answerId: `${id}-a`, questionId: id, type: "radio", correct: null },
			content: [paragraph("a")],
		},
	],
});

const createEditor = (content: object[]) => {
	const element = document.createElement("div");
	document.body.append(element);
	return new Editor({
		element,
		content: { type: "doc", content },
		extensions: [Document, Paragraph, Text, TestQuestion, TestAnswer],
	});
};

describe("findQuestionInsertPositions", () => {
	test("has no handles without questions", () => {
		const editor = createEditor([paragraph("text")]);
		expect(findQuestionInsertPositions(editor.state.doc)).toEqual([]);
		editor.destroy();
	});

	test("puts a handle before and after a single question", () => {
		const editor = createEditor([question("q1")]);
		const { doc } = editor.state;

		expect(findQuestionInsertPositions(doc)).toEqual([
			{ pos: 0, key: "question-insert-before-q1" },
			{ pos: doc.content.size, key: "question-insert-after-q1" },
		]);
		editor.destroy();
	});

	test("puts handles between adjacent questions and around the run", () => {
		const editor = createEditor([question("q1"), question("q2"), question("q3")]);
		const { doc } = editor.state;
		const size = doc.child(0).nodeSize;

		expect(findQuestionInsertPositions(doc)).toEqual([
			{ pos: 0, key: "question-insert-before-q1" },
			{ pos: size, key: "question-insert-after-q1" },
			{ pos: size * 2, key: "question-insert-after-q2" },
			{ pos: size * 3, key: "question-insert-after-q3" },
		]);
		editor.destroy();
	});

	test("treats questions separated by a paragraph as two runs", () => {
		const editor = createEditor([question("q1"), paragraph("between"), question("q2")]);
		const { doc } = editor.state;
		const questionSize = doc.child(0).nodeSize;
		const paragraphEnd = questionSize + doc.child(1).nodeSize;

		expect(findQuestionInsertPositions(doc)).toEqual([
			{ pos: 0, key: "question-insert-before-q1" },
			{ pos: questionSize, key: "question-insert-after-q1" },
			{ pos: paragraphEnd, key: "question-insert-before-q2" },
			{ pos: doc.content.size, key: "question-insert-after-q2" },
		]);
		editor.destroy();
	});
});

describe("insertQuestionAt", () => {
	test("inserts a question of the chosen type at the position and selects its title", () => {
		const editor = createEditor([question("q1"), question("q2")]);
		const pos = editor.state.doc.child(0).nodeSize;

		expect(editor.commands.insertQuestionAt(pos, "rating")).toBe(true);

		const { doc, selection } = editor.state;
		expect(doc.childCount).toBe(3);
		expect(doc.child(1).attrs.type).toBe("rating");
		expect(doc.child(1).firstChild?.type.name).toBe("paragraph");
		expect([doc.child(0), doc.child(2)].map((node) => node.attrs.id)).toEqual(["q1", "q2"]);
		expect(selection.$from.parent).toBe(doc.child(1).child(0));
		editor.destroy();
	});

	test("inserts at the start and at the end of the document", () => {
		const editor = createEditor([question("q1")]);

		editor.commands.insertQuestionAt(0, "text");
		editor.commands.insertQuestionAt(editor.state.doc.content.size, "matrix");

		expect(editor.state.doc.content.content.map((node) => node.attrs.type)).toEqual(["text", "one", "matrix"]);
		expect(editor.state.doc.child(2).attrs.columns.length).toBeGreaterThan(0);
		editor.destroy();
	});
});
