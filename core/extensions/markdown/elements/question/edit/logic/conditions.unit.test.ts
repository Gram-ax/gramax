import QuestionAnswer from "@ext/markdown/elements/answer/edit/models/answer";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import {
	buildConditionLinks,
	getConditionParents,
	getConditionTarget,
	getUserQuestions,
} from "@ext/markdown/elements/question/edit/logic/conditions";
import Question from "@ext/markdown/elements/question/edit/models/question";
import { Editor } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";

const TestQuestion = Question.extend({ addNodeView: () => null });
const TestAnswer = QuestionAnswer.extend({ addNodeView: () => null });

const paragraph = (text?: string) => ({ type: "paragraph", content: text ? [{ type: "text", text }] : undefined });
const answer = (id: string, title: string, showIf: string[] | null = null) => ({
	type: "questionAnswer",
	attrs: { answerId: id, type: "radio", correct: null, showIf },
	content: [paragraph(title)],
});
const question = (
	id: string,
	type: string,
	title: string,
	answers: ReturnType<typeof answer>[] = [],
	showIf: string[] | null = null,
) => ({
	type: "question",
	attrs: { id, type, showIf },
	content: [paragraph(title), ...answers],
});

const createEditor = (blocks: object[]) => {
	const element = document.createElement("div");
	document.body.append(element);
	return new Editor({
		element,
		content: { type: "doc", content: blocks },
		extensions: [Document, Paragraph, Text, TestQuestion, TestAnswer],
	});
};

const positionOf = (editor: Editor, index: number) => {
	let pos = 0;
	for (let i = 0; i < index; i++) pos += editor.state.doc.child(i).nodeSize;
	return pos;
};

const city = question("q-city", "one", "Город", [answer("msk", "Москва"), answer("kzn", "Казань")]);
const free = question("q-free", "text", "Комментарий", [answer("free-a", "")]);
const source = question("q-source", "select", "Источник", [answer("lead", "Лид"), answer("ads", "Реклама")]);
const target = question("q-target", "one", "Цель", [answer("t1", "Один")]);

describe("getConditionParents", () => {
	test("returns option questions fully above the position, in document order", () => {
		const editor = createEditor([city, free, source, target]);

		const parents = getConditionParents(editor.state.doc, positionOf(editor, 3));

		expect(parents.map((p) => p.id)).toEqual(["q-city", "q-source"]);
		editor.destroy();
	});

	test("skips the question the position is inside, and everything below", () => {
		const editor = createEditor([city, source, target]);
		const insideSecond = positionOf(editor, 1) + 3;

		const parents = getConditionParents(editor.state.doc, insideSecond);

		expect(parents.map((p) => p.id)).toEqual(["q-city"]);
		editor.destroy();
	});

	test("takes title from the first paragraph and answers as id/title pairs", () => {
		const editor = createEditor([city, source]);

		const [parent] = getConditionParents(editor.state.doc, positionOf(editor, 1));

		expect(parent).toEqual({
			id: "q-city",
			title: "Город",
			ordinal: 1,
			answers: [
				{ id: "msk", title: "Москва" },
				{ id: "kzn", title: "Казань" },
			],
		});
		editor.destroy();
	});

	test("gives an empty title for an untitled question", () => {
		const editor = createEditor([question("q-empty", "one", "", [answer("a", "A")]), target]);

		const [parent] = getConditionParents(editor.state.doc, positionOf(editor, 1));

		expect(parent.title).toBe("");
		editor.destroy();
	});

	test("numbers parents by their position among all questions of the document", () => {
		const editor = createEditor([paragraph("intro"), city, free, source, target]);

		const parents = getConditionParents(editor.state.doc, positionOf(editor, 4));

		expect(parents.map((p) => [p.id, p.ordinal])).toEqual([
			["q-city", 1],
			["q-source", 3],
		]);
		editor.destroy();
	});
});

describe("getConditionTarget", () => {
	test("describes a question by its title and position among all questions", () => {
		const editor = createEditor([city, free, source]);
		expect(getConditionTarget(editor.state.doc, positionOf(editor, 2))).toEqual({
			ordinal: 3,
			title: "Источник",
			answerTitle: undefined,
		});
		editor.destroy();
	});

	test("describes an answer by its question and its own title", () => {
		const editor = createEditor([city, source]);
		const sourcePos = positionOf(editor, 1);
		const leadPos = sourcePos + 1 + editor.state.doc.child(1).child(0).nodeSize;
		expect(getConditionTarget(editor.state.doc, leadPos)).toEqual({
			ordinal: 2,
			title: "Источник",
			answerTitle: "Лид",
		});
		editor.destroy();
	});
});

describe("buildConditionLinks", () => {
	const summary = (editor: Editor, answerId: string) =>
		buildConditionLinks(editor.state.doc)
			.get(answerId)
			?.map((target) => [target.kind, target.nodeId, target.questionId, target.ordinal, target.answerTitle]);

	test("links an answer to a dependent question", () => {
		const editor = createEditor([city, question("q-why", "text", "Почему?", [answer("w", "")], ["kzn"])]);
		const [target] = buildConditionLinks(editor.state.doc).get("kzn");

		expect(target).toMatchObject({
			kind: "question",
			nodeId: "q-why",
			questionId: "q-why",
			ordinal: 2,
			title: "Почему?",
		});
		expect(editor.state.doc.nodeAt(target.pos)?.attrs.id).toBe("q-why");
		editor.destroy();
	});

	test("links an answer to a dependent answer", () => {
		const editor = createEditor([
			city,
			question("q-office", "select", "Офис", [answer("o1", "Тверская", ["msk"])]),
		]);
		const [target] = buildConditionLinks(editor.state.doc).get("msk");

		expect(target).toMatchObject({ kind: "answer", nodeId: "o1", questionId: "q-office", answerTitle: "Тверская" });
		expect(editor.state.doc.nodeAt(target.pos)?.attrs.answerId).toBe("o1");
		editor.destroy();
	});

	test("one answer can show several targets", () => {
		const editor = createEditor([
			city,
			question("q-office", "select", "Офис", [answer("o1", "Тверская", ["msk"]), answer("o2", "Арбат", ["msk"])]),
			question("q-metro", "text", "Метро", [answer("m", "")], ["msk"]),
		]);

		expect(summary(editor, "msk")).toEqual([
			["answer", "o1", "q-office", 2, "Тверская"],
			["answer", "o2", "q-office", 2, "Арбат"],
			["question", "q-metro", "q-metro", 3, undefined],
		]);
		editor.destroy();
	});

	test("a target with several answers in showIf is listed under each of them", () => {
		const editor = createEditor([city, question("q-why", "text", "Почему?", [answer("w", "")], ["msk", "kzn"])]);

		expect(summary(editor, "msk")).toEqual([["question", "q-why", "q-why", 2, undefined]]);
		expect(summary(editor, "kzn")).toEqual([["question", "q-why", "q-why", 2, undefined]]);
		editor.destroy();
	});

	test("ignores references to deleted answers, answers below and non-option questions", () => {
		const editor = createEditor([
			question("q-early", "text", "Раньше", [answer("e", "")], ["msk"]),
			city,
			question("q-later", "text", "Позже", [answer("l", "")], ["deleted", "free-a"]),
			free,
		]);

		expect([...buildConditionLinks(editor.state.doc).keys()]).toEqual([]);
		editor.destroy();
	});

	test("deleting the source answer drops the link while the target keeps its broken condition", () => {
		const editor = createEditor([city, question("q-why", "text", "Почему?", [answer("w", "")], ["kzn"])]);
		const cityPos = positionOf(editor, 0);
		let kznPos = cityPos + 1;
		editor.state.doc.child(0).forEach((child, offset) => {
			if (child.attrs.answerId === "kzn") kznPos = cityPos + 1 + offset;
		});

		editor.commands.deleteRange({ from: kznPos, to: kznPos + editor.state.doc.nodeAt(kznPos).nodeSize });

		expect(buildConditionLinks(editor.state.doc).has("kzn")).toBe(false);
		const why = editor.state.doc.child(1);
		expect(why.attrs.showIf).toEqual(["kzn"]);
		const parents = getConditionParents(editor.state.doc, positionOf(editor, 1));
		expect(parents.flatMap((parent) => parent.answers.map((a) => a.id))).not.toContain("kzn");
		editor.destroy();
	});
});

describe("getUserQuestions", () => {
	test("lists the employee questions of the article with their ordinals", () => {
		const editor = createEditor([
			question("q-owner", "user", "Ответственный", [answer("o", "")]),
			city,
			question("q-guests", "user", "", [answer("g", "")]),
		]);

		expect(getUserQuestions(editor.state.doc)).toEqual([
			{ id: "q-owner", title: "Ответственный", ordinal: 1 },
			{ id: "q-guests", title: "", ordinal: 3 },
		]);
		editor.destroy();
	});
});
