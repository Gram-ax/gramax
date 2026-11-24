import QuestionAnswer from "@ext/markdown/elements/answer/edit/models/answer";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import Question from "@ext/markdown/elements/question/edit/models/question";
import { numericValueSchema, resolveNumericSettings } from "@ext/quiz/logic/numericAnswer";
import { Editor } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";

const TestQuestion = Question.extend({ addNodeView: () => null });
const TestAnswer = QuestionAnswer.extend({ addNodeView: () => null });

const paragraph = (text?: string) => ({ type: "paragraph", content: text ? [{ type: "text", text }] : undefined });
const answer = (id: string, type: string, correct: boolean | null) => ({
	type: "questionAnswer",
	attrs: { answerId: id, questionId: "q1", type, correct },
	content: [paragraph(id)],
});

const createEditor = (attrs: object, answers: ReturnType<typeof answer>[]) => {
	const element = document.createElement("div");
	document.body.append(element);
	const editor = new Editor({
		element,
		content: {
			type: "doc",
			content: [{ type: "question", attrs: { id: "q1", ...attrs }, content: [paragraph("Title"), ...answers] }],
		},
		extensions: [Document, Paragraph, Text, TestQuestion, TestAnswer],
	});
	editor.commands.setTextSelection(3);
	return editor;
};

const range = (min: number, max: number) => Array.from({ length: Math.max(0, max - min + 1) }, (_, i) => min + i);

const questionNode = (editor: Editor) => editor.state.doc.child(0);
const answerNodes = (editor: Editor) =>
	questionNode(editor).content.content.filter((n) => n.type.name === "questionAnswer");

describe("setQuestionType", () => {
	test("text -> one keeps the title and leaves the single answer", () => {
		const editor = createEditor({ type: "text" }, [answer("a1", "text", null)]);

		expect(editor.commands.setQuestionType("one")).toBe(true);

		expect(questionNode(editor).attrs.type).toBe("one");
		expect(questionNode(editor).child(0).textContent).toBe("Title");
		expect(answerNodes(editor).map((n) => n.attrs.type)).toEqual(["radio"]);
		editor.destroy();
	});

	test("one -> date collapses answers into one date placeholder and keeps the title", () => {
		const editor = createEditor({ type: "one" }, [answer("a1", "radio", null), answer("a2", "radio", null)]);

		editor.commands.setQuestionType("date");

		expect(questionNode(editor).child(0).textContent).toBe("Title");
		expect(answerNodes(editor).map((n) => n.attrs.type)).toEqual(["date"]);
		editor.destroy();
	});

	test("switching away from select resets multiple", () => {
		const editor = createEditor({ type: "select", multiple: true }, [answer("a1", "checkbox", null)]);

		editor.commands.setQuestionType("one");

		expect(questionNode(editor).attrs.multiple).toBe(false);
		editor.destroy();
	});
});

describe("setQuestionMultiple", () => {
	test("select: turning multiple off keeps only the first correct answer", () => {
		const editor = createEditor({ type: "select", multiple: true }, [
			answer("a1", "checkbox", false),
			answer("a2", "checkbox", true),
			answer("a3", "checkbox", true),
		]);

		expect(editor.commands.setQuestionMultiple(false)).toBe(true);

		expect(questionNode(editor).attrs.multiple).toBe(false);
		expect(answerNodes(editor).map((n) => n.attrs.type)).toEqual(["radio", "radio", "radio"]);
		expect(answerNodes(editor).map((n) => n.attrs.correct)).toEqual([false, true, false]);
		editor.destroy();
	});

	test("select: turning multiple on switches answers to checkbox", () => {
		const editor = createEditor({ type: "select" }, [answer("a1", "radio", true), answer("a2", "radio", false)]);

		editor.commands.setQuestionMultiple(true);

		expect(questionNode(editor).attrs.multiple).toBe(true);
		expect(answerNodes(editor).map((n) => n.attrs.type)).toEqual(["checkbox", "checkbox"]);
		expect(answerNodes(editor).map((n) => n.attrs.correct)).toEqual([true, false]);
		editor.destroy();
	});

	test("answer options: turning multiple on makes one into many and keeps correct marks", () => {
		const editor = createEditor({ type: "one" }, [answer("a1", "radio", true), answer("a2", "radio", false)]);

		expect(editor.commands.setQuestionMultiple(true)).toBe(true);

		expect(questionNode(editor).attrs.type).toBe("many");
		expect(questionNode(editor).attrs.multiple).toBe(false);
		expect(answerNodes(editor).map((n) => n.attrs.type)).toEqual(["checkbox", "checkbox"]);
		expect(answerNodes(editor).map((n) => n.attrs.correct)).toEqual([true, false]);
		editor.destroy();
	});

	test("answer options: turning multiple off makes many into one and keeps the first correct", () => {
		const editor = createEditor({ type: "many" }, [answer("a1", "checkbox", true), answer("a2", "checkbox", true)]);

		editor.commands.setQuestionMultiple(false);

		expect(questionNode(editor).attrs.type).toBe("one");
		expect(answerNodes(editor).map((n) => n.attrs.type)).toEqual(["radio", "radio"]);
		expect(answerNodes(editor).map((n) => n.attrs.correct)).toEqual([true, false]);
		editor.destroy();
	});

	test("is rejected for types without multiple support", () => {
		const editor = createEditor({ type: "date" }, [answer("a1", "date", null)]);

		expect(editor.commands.setQuestionMultiple(true)).toBe(false);
		expect(questionNode(editor).attrs.multiple).toBe(false);
		editor.destroy();
	});
});

describe("setQuestionRequired", () => {
	test("the toolbar toggle marks the question required and back", () => {
		const editor = createEditor({ type: "one" }, [answer("a1", "radio", null)]);
		const toggle = () => editor.chain().focus(1).setQuestionRequired(!questionNode(editor).attrs.required).run();

		toggle();
		expect(questionNode(editor).attrs.required).toBe(true);
		toggle();
		expect(questionNode(editor).attrs.required).toBe(false);
		editor.destroy();
	});
});

describe("setQuestionRange", () => {
	test("a date question becomes a period and back", () => {
		const editor = createEditor({ type: "date" }, [answer("d", "date", null)]);

		expect(editor.commands.setQuestionRange(true)).toBe(true);
		expect(questionNode(editor).attrs.range).toBe(true);
		editor.commands.setQuestionRange(false);
		expect(questionNode(editor).attrs.range).toBe(false);
		editor.destroy();
	});

	test("is rejected for other types, and switching away from date resets it", () => {
		const editor = createEditor({ type: "date", range: true }, [answer("d", "date", null)]);

		editor.commands.setQuestionType("text");

		expect(questionNode(editor).attrs.range).toBe(false);
		expect(editor.commands.setQuestionRange(true)).toBe(false);
		editor.destroy();
	});
});

describe("setQuestionSettings", () => {
	test("sets settings of the question at the given position without moving the selection", () => {
		const editor = createEditor({ type: "slider" }, [answer("v", "slider", null)]);
		const selection = editor.state.selection.from;

		expect(editor.commands.setQuestionSettings({ min: 1, max: 20, unit: "ч" }, 0)).toBe(true);

		expect(questionNode(editor).attrs).toMatchObject({ min: 1, max: 20, unit: "ч" });
		expect(editor.state.selection.from).toBe(selection);
		editor.destroy();
	});

	test("does nothing when the position is not a question", () => {
		const editor = createEditor({ type: "scale" }, [answer("v", "scale", null)]);
		expect(editor.commands.setQuestionSettings({ minLabel: "Нет" }, 1)).toBe(false);
		editor.destroy();
	});

	test("switching to a matrix fills the Likert columns, switching away clears them", () => {
		const editor = createEditor({ type: "one" }, [answer("a1", "radio", true), answer("a2", "radio", false)]);
		editor.commands.setQuestionType("matrix");
		expect(questionNode(editor).attrs.columns).toHaveLength(5);
		expect(answerNodes(editor).map((n) => [n.attrs.type, n.attrs.correct])).toEqual([
			["matrix", null],
			["matrix", null],
		]);
		editor.commands.setQuestionType("ranking");
		expect(questionNode(editor).attrs.columns).toBeNull();
		expect(answerNodes(editor)).toHaveLength(2);
		editor.destroy();
	});

	test("switching to another type clears the settings", () => {
		const editor = createEditor({ type: "number", min: 1, unit: "лет", correctValue: 5 }, [
			answer("v", "number", null),
		]);
		editor.commands.setQuestionType("text");
		expect(questionNode(editor).attrs).toMatchObject({ min: null, unit: null, correctValue: null });
		editor.destroy();
	});
});

describe("settings side effects and compatible type changes", () => {
	test("the NPS preset fixes 0–10 and drops the correct value", () => {
		const editor = createEditor({ type: "scale", min: 1, max: 5, correctValue: 3 }, [answer("v", "scale", null)]);
		editor.commands.setQuestionSettings({ preset: "nps" }, 0);
		expect(questionNode(editor).attrs).toMatchObject({ preset: "nps", min: 0, max: 10, correctValue: null });
		editor.destroy();
	});

	test("switching number to slider keeps the range and the unit, switching to rating keeps only the max", () => {
		const editor = createEditor({ type: "number", min: 1, max: 20, unit: "ч", placeholder: "Часы" }, [
			answer("v", "number", null),
		]);
		editor.commands.setQuestionType("slider");
		expect(questionNode(editor).attrs).toMatchObject({ min: 1, max: 20, unit: "ч", placeholder: null });
		editor.commands.setQuestionType("rating");
		expect(questionNode(editor).attrs).toMatchObject({ min: null, max: 20, unit: null });
		editor.destroy();
	});

	test.each([
		["slider", 8, 20],
		["number", -1000, 888],
	])("switching %s with %p–%p to scale applies a bounded scale that accepts its values", (type, min, max) => {
		const editor = createEditor({ type, min, max }, [answer("v", type, null)]);
		editor.commands.setQuestionType("scale");
		const settings = resolveNumericSettings("scale", questionNode(editor).attrs);
		const schema = numericValueSchema(settings);
		const values = range(settings.min, settings.max);

		expect(values.length).toBeGreaterThanOrEqual(3);
		expect(values.length).toBeLessThanOrEqual(11);
		for (const value of values) expect(schema.safeParse(value).success).toBe(true);
		editor.destroy();
	});

	test("turning several choices off in a matrix drops the per-row limits", () => {
		const editor = createEditor({ type: "matrix", multiple: true, minPerRow: 1, maxPerRow: 2 }, [
			answer("r", "matrix", null),
		]);
		editor.commands.setQuestionSettings({ multiple: null }, 0);
		expect(questionNode(editor).attrs).toMatchObject({ multiple: false, minPerRow: null, maxPerRow: null });
		editor.destroy();
	});
});

test("settings are stored with the type of their attribute", () => {
	const editor = createEditor({ type: "rating" }, [answer("v", "rating", null)]);
	editor.commands.setQuestionSettings({ step: "0.5", max: "7", shuffle: "true" } as never, 0);
	expect(questionNode(editor).attrs).toMatchObject({ step: 0.5, max: 7, shuffle: true });
	editor.destroy();
});
