import { formatLinksCount } from "@ext/conditions/logic/formatLinksCount";
import t from "@ext/localization/locale/translate";
import QuestionAnswer from "@ext/markdown/elements/answer/edit/models/answer";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import Question from "@ext/markdown/elements/question/edit/models/question";
import { act, fireEvent, render, screen } from "@testing-library/react";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { Editor } from "@tiptap/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { AnswerLinksButton } from "./ConditionLinks";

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
	return new Editor({
		element,
		content: {
			type: "doc",
			content: [
				question("q-city", "one", "Город", [answer("msk", "Москва"), answer("kzn", "Казань")]),
				question("q-why", "text", "Почему Казань?", [answer("w", "")], ["kzn"]),
				question("q-office", "select", "Офис", [answer("o1", "", ["kzn"])]),
			],
		},
		extensions: [Document, Paragraph, Text, TestQuestion, TestAnswer],
	});
};

const renderButton = (editor: Editor, answerId: string) =>
	render(
		<TooltipProvider>
			<AnswerLinksButton answerId={answerId} editor={editor} />
		</TooltipProvider>,
	).container;

const linksTrigger = (count: number) =>
	screen.getByRole("button", { name: t("conditions.links.shows-aria", { items: formatLinksCount(count) }) });

describe("AnswerLinksButton", () => {
	let editor: Editor;

	beforeAll(() => {
		Element.prototype.scrollIntoView = jest.fn();
	});

	beforeEach(() => {
		editor = createEditor();
	});

	afterEach(() => editor.destroy());

	test("shows the count of dependent items", () => {
		renderButton(editor, "kzn");

		expect(linksTrigger(2).textContent).toBe(t("conditions.links.shows", { count: 2 }));
	});

	test("an answer without dependents gets no trigger", () => {
		const container = renderButton(editor, "msk");

		expect(container.textContent).toBe("");
	});

	test("lists the question and the answer, naming an untitled answer", () => {
		renderButton(editor, "kzn");
		fireEvent.click(linksTrigger(2));

		expect(
			screen.getByRole("button", {
				name: `${t("editor.question.condition.go-to-question")}: ${t("quiz.info.question")} 2 · Почему Казань?`,
			}),
		).not.toBeNull();
		const untitled = t("editor.question.condition.link-answer", {
			title: t("editor.question.condition.untitled-answer"),
		});
		const answerRow = screen.getByRole("button", {
			name: `${t("editor.question.condition.go-to-answer")}: ${untitled}`,
		});
		expect(answerRow.textContent).toContain(`${t("quiz.info.question")} 3 · Офис`);
	});

	test("opening the list leaves the document untouched", () => {
		const before = editor.state.doc.toJSON();
		const onUpdate = jest.fn();
		editor.on("update", onUpdate);
		renderButton(editor, "kzn");

		fireEvent.click(linksTrigger(2));

		expect(editor.state.doc.toJSON()).toEqual(before);
		expect(onUpdate).not.toHaveBeenCalled();
	});

	test("going to a target puts the caret inside it without changing the document", async () => {
		const before = editor.state.doc.toJSON();
		renderButton(editor, "kzn");
		fireEvent.click(linksTrigger(2));

		fireEvent.click(
			screen.getByRole("button", {
				name: `${t("editor.question.condition.go-to-question")}: ${t("quiz.info.question")} 2 · Почему Казань?`,
			}),
		);
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 0));
		});

		const { $from } = editor.state.selection;
		expect($from.node($from.depth - 1).attrs.id).toBe("q-why");
		expect(editor.state.doc.toJSON()).toEqual(before);
	});
});
