import answerSchema from "@ext/markdown/elements/answer/edit/models/answerSchema";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import QuestionStateUpdater from "@ext/markdown/elements/question/edit/logic/questionStateUpdater";
import questionSchema from "@ext/markdown/elements/question/edit/models/questionSchema";
import getExtensionOptions from "@ext/markdown/logic/getExtensionOptions";
import { Editor, Extension, type JSONContent, Node } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { Plugin } from "@tiptap/pm/state";

const Question = Node.create({
	...getExtensionOptions({ schema: questionSchema, name: "question" }),
	renderHTML: () => ["div", 0],
	addProseMirrorPlugins() {
		return [QuestionStateUpdater.bind(this)()];
	},
});

const QuestionAnswer = Node.create({
	...getExtensionOptions({ schema: answerSchema, name: "questionAnswer" }),
	renderHTML: () => ["div", 0],
});

const AppendsMetaTransaction = Extension.create({
	name: "appendsMetaTransaction",
	priority: 1000,
	addProseMirrorPlugins: () => [
		new Plugin({
			appendTransaction: (transactions, _, newState) =>
				transactions.some((tr) => tr.docChanged) ? newState.tr.setMeta("touched", true) : null,
		}),
	],
});

const paragraph = (value: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text: value }] });

const answer = (answerId: string, correct: boolean): JSONContent => ({
	type: "questionAnswer",
	attrs: { questionId: "q1", type: "radio", answerId, correct },
	content: [paragraph(answerId)],
});

const open = (extra: Extension[] = []) =>
	new Editor({
		element: document.createElement("div"),
		content: {
			type: "doc",
			content: [
				paragraph("Before"),
				{
					type: "question",
					attrs: { id: "q1", type: "one" },
					content: [paragraph("Question"), answer("A", true), answer("B", false), answer("C", false)],
				},
			],
		},
		extensions: [...extra, Document, Paragraph, Text, Question, QuestionAnswer],
	});

const correctById = (editor: Editor) => {
	const result: Record<string, boolean> = {};
	editor.state.doc.descendants((node) => {
		if (node.type.name === "questionAnswer") result[node.attrs.answerId] = node.attrs.correct;
	});
	return result;
};

const markCorrect = (editor: Editor, answerId: string) => {
	editor.state.doc.descendants((node, pos) => {
		if (node.attrs.answerId !== answerId) return;
		editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, "correct", true));
	});
};

describe("QuestionStateUpdater for a single answer question", () => {
	test("a new correct answer clears the previous one when the cursor is outside the question", () => {
		const editor = open();
		editor.commands.setTextSelection(2);

		markCorrect(editor, "B");

		expect(correctById(editor)).toEqual({ A: false, B: true, C: false });
	});

	test("a new correct answer clears the previous one when another plugin appends a transaction", () => {
		const editor = open([AppendsMetaTransaction]);
		editor.state.doc.descendants((node, pos) => {
			if (node.attrs.answerId === "B") editor.commands.setTextSelection(pos + 2);
		});

		markCorrect(editor, "B");

		expect(correctById(editor)).toEqual({ A: false, B: true, C: false });
	});
});
