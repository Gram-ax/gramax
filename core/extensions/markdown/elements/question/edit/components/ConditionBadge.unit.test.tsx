import t from "@ext/localization/locale/translate";
import QuestionAnswer from "@ext/markdown/elements/answer/edit/models/answer";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import Question from "@ext/markdown/elements/question/edit/models/question";
import { render } from "@testing-library/react";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { Editor } from "@tiptap/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { AnswerConditionSummary } from "./ConditionBadge";

const TestQuestion = Question.extend({ addNodeView: () => null, addDecorations: () => null });
const TestAnswer = QuestionAnswer.extend({ addNodeView: () => null });

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const answer = (id: string, title: string, showIf: string[] | null = null) => ({
	type: "questionAnswer",
	attrs: { answerId: id, type: "radio", correct: null, showIf },
	content: [paragraph(title)],
});
const question = (id: string, title: string, answers: ReturnType<typeof answer>[]) => ({
	type: "question",
	attrs: { id, type: "one" },
	content: [paragraph(title), ...answers],
});

const createEditor = (showIf: string[]) => {
	const element = document.createElement("div");
	document.body.append(element);
	const editor = new Editor({
		element,
		content: {
			type: "doc",
			content: [
				question("q-city", "Город", [answer("msk", "Москва"), answer("kzn", "Казань")]),
				question("q-office", "Офис", [answer("o1", "Тверская", showIf)]),
			],
		},
		extensions: [Document, Paragraph, Text, TestQuestion, TestAnswer],
	});
	const officePos = editor.state.doc.child(0).nodeSize;
	const answerPos = officePos + 1 + editor.state.doc.child(1).child(0).nodeSize;
	return { editor, answerPos };
};

const renderSummary = (showIf: string[]) => {
	const { editor, answerPos } = createEditor(showIf);
	const { container } = render(
		<TooltipProvider>
			<AnswerConditionSummary editor={editor} getPos={() => answerPos} showIf={showIf} />
		</TooltipProvider>,
	);
	return { container, editor };
};

describe("AnswerConditionSummary", () => {
	test("reads as an additional condition of the answer", () => {
		const { container, editor } = renderSummary(["msk", "kzn"]);
		const or = t("conditions.or");

		expect(container.textContent).toBe(
			`${t("editor.question.condition.answer-lead")} «Город» — «Москва» ${or} «Казань»${t("conditions.edit")}`,
		);
		editor.destroy();
	});

	test("a condition on a deleted answer shows the error and the fix action", () => {
		const { container, editor } = renderSummary(["deleted"]);

		expect(container.textContent).toContain(t("conditions.broken"));
		expect(container.textContent).toContain(t("conditions.fix"));
		editor.destroy();
	});
});
