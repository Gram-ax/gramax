import QuestionAnswer from "@ext/markdown/elements/answer/edit/models/answer";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import Question from "@ext/markdown/elements/question/edit/models/question";
import { getSchema } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { Node } from "@tiptap/pm/model";
import { Transform } from "@tiptap/pm/transform";
import { collectEditorQuestions, isSameQuestionList, touchesQuestions } from "./collectEditorQuestions";

const schema = getSchema([Document, Paragraph, Text, Question, QuestionAnswer]);

const paragraph = (text: string) => ({ type: "paragraph", content: text ? [{ type: "text", text }] : undefined });
const question = (id: string, title: string, required = false) => ({
	type: "question",
	attrs: { id, type: "text", required },
	content: [
		paragraph(title),
		{ type: "questionAnswer", attrs: { answerId: `${id}-a`, type: "text" }, content: [paragraph("")] },
	],
});

const doc = (...content: object[]) => Node.fromJSON(schema, { type: "doc", content });

describe("collectEditorQuestions", () => {
	test("lists questions in document order with their title and required flag", () => {
		expect(
			collectEditorQuestions(doc(paragraph("Вступление"), question("q1", " Город "), question("q2", "", true))),
		).toEqual([
			{ id: "q1", title: "Город", required: false },
			{ id: "q2", title: "", required: true },
		]);
	});

	test("an article without questions has an empty list", () => {
		expect(collectEditorQuestions(doc(paragraph("Текст")))).toEqual([]);
	});

	test("lists differ when a title or the required flag changes", () => {
		const list = [{ id: "q1", title: "Город", required: false }];
		expect(isSameQuestionList(list, [{ ...list[0] }])).toBe(true);
		expect(isSameQuestionList(list, [{ ...list[0], title: "Офис" }])).toBe(false);
		expect(isSameQuestionList(list, [{ ...list[0], required: true }])).toBe(false);
		expect(isSameQuestionList(list, [])).toBe(false);
	});
});

describe("touchesQuestions", () => {
	const article = () => doc(paragraph("Вступление"), question("q1", "Город"), paragraph("Финал"));
	const posOf = (root: Node, predicate: (node: Node) => boolean) => {
		let found = -1;
		root.descendants((node, pos) => {
			if (found === -1 && predicate(node)) found = pos;
			return found === -1;
		});
		return found;
	};
	const questionPos = (root: Node) => posOf(root, (node) => node.type.name === "question");

	test("typing in a paragraph outside questions does not touch them", () => {
		const root = article();
		expect(touchesQuestions(new Transform(root).insert(2, schema.text("!")))).toBe(false);
		const last = root.content.size - 1;
		expect(touchesQuestions(new Transform(root).insert(last, schema.text("!")))).toBe(false);
	});

	test("typing in a question title touches it", () => {
		const root = article();
		expect(touchesQuestions(new Transform(root).insert(questionPos(root) + 2, schema.text("!")))).toBe(true);
	});

	test("deleting a question touches it", () => {
		const root = article();
		const pos = questionPos(root);
		expect(touchesQuestions(new Transform(root).delete(pos, pos + root.nodeAt(pos).nodeSize))).toBe(true);
	});

	test("inserting a question touches it", () => {
		const root = doc(paragraph("Вступление"));
		const inserted = Node.fromJSON(schema, question("q2", "Офис"));
		expect(touchesQuestions(new Transform(root).insert(root.content.size, inserted))).toBe(true);
	});

	test("changing a question attribute touches it", () => {
		const root = article();
		expect(touchesQuestions(new Transform(root).setNodeAttribute(questionPos(root), "required", true))).toBe(true);
	});
});
