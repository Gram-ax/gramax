import QuestionAnswer from "@ext/markdown/elements/answer/edit/models/answer";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import * as conditions from "@ext/markdown/elements/question/edit/logic/conditions";
import Question from "@ext/markdown/elements/question/edit/models/question";
import { Editor } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import type { Node } from "@tiptap/pm/model";
import { getConditionLinks } from "./conditionLinksPlugin";

const TestQuestion = Question.extend({ addNodeView: () => null, addDecorations: () => null });
const TestAnswer = QuestionAnswer.extend({ addNodeView: () => null });

const paragraph = (text: string) => ({ type: "paragraph", content: text ? [{ type: "text", text }] : undefined });
const answer = (id: string, title: string, showIf: string[] | null = null) => ({
	type: "questionAnswer",
	attrs: { answerId: id, type: "radio", correct: null, showIf },
	content: [paragraph(title)],
});
const question = (id: string, type: string, title: string, answers: object[], showIf: string[] | null = null) => ({
	type: "question",
	attrs: { id, type, showIf },
	content: [paragraph(title), ...answers],
});

const createEditor = () => {
	const element = document.createElement("div");
	document.body.append(element);
	const editor = new Editor({
		element,
		content: {
			type: "doc",
			content: [
				paragraph("Вступление"),
				question("q-city", "one", "Город", [answer("msk", "Москва"), answer("kzn", "Казань")]),
				question("q-why", "text", "Почему?", [answer("w", "")], ["kzn"]),
				question("q-office", "select", "Офис", [answer("o1", "Баумана", ["kzn"])]),
				paragraph("Финал"),
			],
		},
		extensions: [Document, Paragraph, Text, TestQuestion, TestAnswer],
	});
	return editor;
};

const findPos = (doc: Node, test: (node: Node) => boolean) => {
	let found = -1;
	doc.descendants((node, pos) => {
		if (found >= 0) return false;
		if (test(node)) found = pos;
		return true;
	});
	return found;
};

const links = (editor: Editor) => getConditionLinks(editor.state);
const targets = (editor: Editor) => links(editor).get("kzn") ?? [];
const textEnd = (editor: Editor, text: string) =>
	findPos(editor.state.doc, (node) => node.isText && node.text === text) + text.length;

describe("conditionLinksPlugin", () => {
	let editor: Editor;
	let build: jest.SpyInstance;

	beforeEach(() => {
		editor = createEditor();
		build = jest.spyOn(conditions, "buildConditionLinks");
	});

	afterEach(() => {
		build.mockRestore();
		editor.destroy();
	});

	test("an edit before the questions only shifts the targets", () => {
		editor.commands.insertContentAt(1, "Новое ");

		expect(build).not.toHaveBeenCalled();
		for (const target of targets(editor)) {
			const node = editor.state.doc.nodeAt(target.pos);
			expect(target.kind === "question" ? node?.attrs.id : node?.attrs.answerId).toBe(target.nodeId);
		}
	});

	test("an edit after the questions keeps the same index", () => {
		const before = links(editor);

		editor.commands.insertContentAt(textEnd(editor, "Финал"), "!");

		expect(build).not.toHaveBeenCalled();
		expect(links(editor)).toBe(before);
	});

	test("typing in a question title rereads the title without a rebuild", () => {
		editor.commands.insertContentAt(textEnd(editor, "Почему?"), " Расскажите");

		expect(build).not.toHaveBeenCalled();
		expect(targets(editor).find((target) => target.nodeId === "q-why")?.title).toBe("Почему? Расскажите");
	});

	test("typing in an answer rereads the answer text without a rebuild", () => {
		editor.commands.insertContentAt(textEnd(editor, "Баумана"), " 10");

		expect(build).not.toHaveBeenCalled();
		expect(targets(editor).find((target) => target.nodeId === "o1")?.answerTitle).toBe("Баумана 10");
	});

	test("a changed condition rebuilds the index", () => {
		const cityPos = findPos(editor.state.doc, (node) => node.attrs.id === "q-city");
		const mskPos = findPos(editor.state.doc, (node) => node.attrs.answerId === "msk");
		const officePos = findPos(editor.state.doc, (node) => node.attrs.id === "q-office");
		expect(cityPos).toBeLessThan(mskPos);

		editor.view.dispatch(editor.state.tr.setNodeAttribute(officePos, "showIf", ["msk"]));

		expect(build).toHaveBeenCalledTimes(1);
		expect(
			links(editor)
				?.get("msk")
				?.map((target) => target.nodeId),
		).toEqual(["q-office"]);
	});

	test("deleting a dependent question rebuilds the index without it", () => {
		const whyPos = findPos(editor.state.doc, (node) => node.attrs.id === "q-why");

		editor.commands.deleteRange({ from: whyPos, to: whyPos + editor.state.doc.nodeAt(whyPos).nodeSize });

		expect(build).toHaveBeenCalledTimes(1);
		expect(targets(editor).map((target) => target.nodeId)).toEqual(["o1"]);
	});

	test("splitting a title is structural and rebuilds the index", () => {
		editor.commands.setTextSelection(textEnd(editor, "Почему?"));
		editor.commands.splitBlock();

		expect(build).toHaveBeenCalled();
	});
});
