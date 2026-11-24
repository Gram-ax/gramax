import t from "@ext/localization/locale/translate";
import QuestionAnswer from "@ext/markdown/elements/answer/edit/models/answer";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import Question from "@ext/markdown/elements/question/edit/models/question";
import { fireEvent, render, screen } from "@testing-library/react";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { Editor } from "@tiptap/react";
import { GlassToolbar } from "@ui-kit/GlassToolbar";
import { TooltipProvider } from "@ui-kit/Tooltip";
import QuestionActions from "./QuestionActions";

let mockShuffleQuestions = false;
jest.mock("@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider", () => ({
	useArticlePropsStore: (selector: (store: unknown) => unknown) =>
		selector({ data: { quiz: { shuffleQuestions: mockShuffleQuestions } } }),
}));

const TestQuestion = Question.extend({ addNodeView: () => null });
const TestAnswer = QuestionAnswer.extend({ addNodeView: () => null });

const createEditor = (type: string) => {
	const element = document.createElement("div");
	document.body.append(element);
	return new Editor({
		element,
		content: {
			type: "doc",
			content: [
				{
					type: "question",
					attrs: { id: "q", type },
					content: [
						{ type: "paragraph", content: [{ type: "text", text: "Вопрос" }] },
						{
							type: "questionAnswer",
							attrs: { answerId: "a", type: "radio", correct: null },
							content: [{ type: "paragraph", content: [{ type: "text", text: "Ответ" }] }],
						},
					],
				},
			],
		},
		extensions: [Document, Paragraph, Text, TestQuestion, TestAnswer],
	});
};

const openTypeMenu = () => {
	const trigger = screen.getByRole("button", { name: t("editor.question.types.name") });
	fireEvent.keyDown(trigger, { key: "Enter" });
};

const renderActions = (editor: Editor) =>
	render(
		<TooltipProvider>
			<GlassToolbar>
				<QuestionActions editor={editor} getPos={() => 0} node={editor.state.doc.child(0)} />
			</GlassToolbar>
		</TooltipProvider>,
	);

describe("QuestionActions type menu", () => {
	beforeEach(() => {
		jest.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
			callback(0);
			return 0;
		});
	});

	afterEach(() => jest.restoreAllMocks());

	beforeAll(() => {
		Element.prototype.scrollIntoView = jest.fn();
		Element.prototype.hasPointerCapture = jest.fn(() => false);
		Element.prototype.releasePointerCapture = jest.fn();
	});

	test("the multiple toggle applies without closing the menu or focusing the editor", () => {
		const editor = createEditor("one");
		const focus = jest.spyOn(editor.view, "focus");
		renderActions(editor);
		openTypeMenu();

		fireEvent.click(screen.getByRole("menuitemcheckbox", { name: t("editor.question.multiple.answers") }));

		expect(editor.state.doc.child(0).attrs.type).toBe("many");
		expect(screen.getByRole("menu")).not.toBeNull();
		expect(focus).not.toHaveBeenCalled();
		editor.destroy();
	});

	test("the range toggle applies without closing the menu or focusing the editor", () => {
		const editor = createEditor("date");
		const focus = jest.spyOn(editor.view, "focus");
		renderActions(editor);
		openTypeMenu();

		fireEvent.click(screen.getByRole("menuitemcheckbox", { name: t("editor.question.range") }));

		expect(editor.state.doc.child(0).attrs.range).toBe(true);
		expect(screen.getByRole("menu")).not.toBeNull();
		expect(focus).not.toHaveBeenCalled();
		editor.destroy();
	});

	test("the employee type, marked as signed-in only, can still be selected", () => {
		const editor = createEditor("one");
		renderActions(editor);
		openTypeMenu();

		fireEvent.click(screen.getByRole("menuitemradio", { name: t("editor.question.types.user") }));

		expect(editor.state.doc.child(0).attrs.type).toBe("user");
		editor.destroy();
	});
});

describe("QuestionActions pin", () => {
	afterEach(() => {
		mockShuffleQuestions = false;
	});

	test("is offered only when the test shuffles its questions", () => {
		renderActions(createEditor("one"));
		expect(screen.queryByRole("button", { name: t("editor.question.pinned") })).toBeNull();
	});

	test("keeps the question in place and lets it go again", () => {
		mockShuffleQuestions = true;
		const editor = createEditor("one");
		const { rerender } = renderActions(editor);
		fireEvent.click(screen.getByRole("button", { name: t("editor.question.pinned") }));
		expect(editor.state.doc.child(0).attrs.pinned).toBe(true);

		rerender(
			<TooltipProvider>
				<GlassToolbar>
					<QuestionActions editor={editor} getPos={() => 0} node={editor.state.doc.child(0)} />
				</GlassToolbar>
			</TooltipProvider>,
		);
		fireEvent.click(screen.getByRole("button", { name: t("editor.question.pinned") }));
		expect(editor.state.doc.child(0).attrs.pinned).toBeNull();
		editor.destroy();
	});
});
