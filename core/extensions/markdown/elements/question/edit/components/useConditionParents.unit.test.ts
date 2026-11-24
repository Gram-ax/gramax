import QuestionAnswer from "@ext/markdown/elements/answer/edit/models/answer";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import Question from "@ext/markdown/elements/question/edit/models/question";
import { Editor } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { setNodeShowIf } from "./useConditionParents";

const createEditor = () => {
	const element = document.createElement("div");
	document.body.append(element);
	return new Editor({
		element,
		content: {
			type: "doc",
			content: [
				{
					type: "question",
					attrs: { id: "q", type: "one" },
					content: [
						{ type: "paragraph", content: [{ type: "text", text: "Офис" }] },
						{
							type: "questionAnswer",
							attrs: { answerId: "o1", type: "radio" },
							content: [{ type: "paragraph", content: [{ type: "text", text: "Первый" }] }],
						},
					],
				},
			],
		},
		extensions: [
			Document,
			Paragraph,
			Text,
			Question.extend({ addNodeView: () => null }),
			QuestionAnswer.extend({ addNodeView: () => null }),
		],
	});
};

const showIfAt = (editor: Editor) => editor.state.doc.nodeAt(0).attrs.showIf;

describe("setNodeShowIf", () => {
	test("writes the answer ids", () => {
		const editor = createEditor();

		setNodeShowIf(editor, 0, ["msk", "kzn"]);

		expect(showIfAt(editor)).toEqual(["msk", "kzn"]);
		editor.destroy();
	});

	test("writes null for an empty list, never an empty array", () => {
		const editor = createEditor();
		setNodeShowIf(editor, 0, ["msk"]);

		setNodeShowIf(editor, 0, []);

		expect(showIfAt(editor)).toBeNull();
		editor.destroy();
	});

	test("writes null when the condition is removed", () => {
		const editor = createEditor();
		setNodeShowIf(editor, 0, ["msk"]);

		setNodeShowIf(editor, 0, null);

		expect(showIfAt(editor)).toBeNull();
		editor.destroy();
	});

	test("does nothing on a destroyed editor", () => {
		const editor = createEditor();
		editor.destroy();

		expect(() => setNodeShowIf(editor, 0, ["msk"])).not.toThrow();
	});
});
