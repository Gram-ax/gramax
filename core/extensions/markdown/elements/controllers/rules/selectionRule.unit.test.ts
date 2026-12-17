import { editName as BLOCK_FIELD } from "@ext/markdown/elements/blockContentField/consts";
import blockFieldSchema from "@ext/markdown/elements/blockContentField/edit/models/blockFieldSchema";
import { editName as BLOCK_PROPERTY } from "@ext/markdown/elements/blockProperty/consts";
import blockPropertySchema from "@ext/markdown/elements/blockProperty/edit/models/blockPropertySchema";
import Controllers from "@ext/markdown/elements/controllers/controllers";
import isTemplateEditableBlock from "@ext/markdown/elements/controllers/helpers/isTemplateEditableBlock";
import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import { Editor, type JSONContent, Mark, Node } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { TextSelection } from "@tiptap/pm/state";

const TestBlockProperty = Node.create({
	name: BLOCK_PROPERTY,
	group: "block",
	content: "block+",
	isolating: blockPropertySchema.isolating,
	defining: blockPropertySchema.defining,
	addAttributes: () => ({ bind: { default: "" } }),
	parseHTML: () => [{ tag: BLOCK_PROPERTY }],
	renderHTML: () => [BLOCK_PROPERTY, 0],
});

const TestBlockField = Node.create({
	name: BLOCK_FIELD,
	group: "block",
	content: "block+",
	isolating: blockFieldSchema.isolating,
	defining: blockFieldSchema.defining,
	addAttributes: () => ({ bind: { default: "" }, placeholder: { default: null } }),
	parseHTML: () => [{ tag: BLOCK_FIELD }],
	renderHTML: () => [BLOCK_FIELD, 0],
});

const TestBold = Mark.create({
	name: "bold",
	parseHTML: () => [{ tag: "strong" }],
	renderHTML: () => ["strong", 0],
});

const p = (text?: string): JSONContent => ({
	type: "paragraph",
	...(text ? { content: [{ type: "text", text }] } : {}),
});

const createTemplateEditor = (content: JSONContent) => {
	const element = document.createElement("div");
	document.body.append(element);
	return new Editor({
		element,
		content,
		extensions: [
			Document.extend({ content: "paragraph block+" }),
			Paragraph,
			Text,
			TestBold,
			TestBlockProperty,
			TestBlockField,
			Controllers.configure({ editable: true }),
		],
	});
};

const findTextPos = (editor: Editor, needle: string): { from: number; to: number } => {
	let result: { from: number; to: number } | null = null;
	editor.state.doc.descendants((node, pos) => {
		if (result || !node.isText || !node.text) return;
		const idx = node.text.indexOf(needle);
		if (idx !== -1) {
			result = { from: pos + idx, to: pos + idx + needle.length };
		}
	});
	if (!result) throw new Error(`Text not found in doc: ${needle}`);
	return result;
};

describe("template selectionRule", () => {
	let editor: Editor;

	afterEach(() => {
		editor?.destroy();
	});

	test("rejects deleting selection that starts in block-property and crosses into next template paragraph", () => {
		editor = createTemplateEditor({
			type: "doc",
			content: [
				p("Article title"),
				{ type: BLOCK_PROPERTY, attrs: { bind: "body" }, content: [p("User text")] },
				p("Template text after"),
			],
		});

		const beforeJson = editor.getJSON();
		const userPos = findTextPos(editor, "User text");
		const templatePos = findTextPos(editor, "Template text after");

		editor.commands.setTextSelection({ from: userPos.from + 2, to: templatePos.from + 4 });
		editor.commands.deleteSelection();

		expect(editor.getJSON()).toEqual(beforeJson);
	});

	test("rejects deleting selection that starts in block-field and crosses into next template paragraph", () => {
		editor = createTemplateEditor({
			type: "doc",
			content: [
				p("Article title"),
				{ type: BLOCK_FIELD, attrs: { bind: "field-1" }, content: [p("Field text")] },
				p("Template text after"),
			],
		});

		const beforeJson = editor.getJSON();
		const fieldPos = findTextPos(editor, "Field text");
		const templatePos = findTextPos(editor, "Template text after");

		editor.commands.setTextSelection({ from: fieldPos.from + 2, to: templatePos.from + 4 });
		editor.commands.deleteSelection();

		expect(editor.getJSON()).toEqual(beforeJson);
	});

	test("rejects deleting selection that starts in previous template paragraph and ends inside block-property", () => {
		editor = createTemplateEditor({
			type: "doc",
			content: [
				p("Article title"),
				p("Template text before"),
				{ type: BLOCK_PROPERTY, attrs: { bind: "body" }, content: [p("User text")] },
			],
		});

		const beforeJson = editor.getJSON();
		const templatePos = findTextPos(editor, "Template text before");
		const userPos = findTextPos(editor, "User text");

		editor.commands.setTextSelection({ from: templatePos.from + 5, to: userPos.to });
		editor.commands.deleteSelection();

		expect(editor.getJSON()).toEqual(beforeJson);
	});

	test("rejects deleting selection spanning across two separate editable blocks", () => {
		editor = createTemplateEditor({
			type: "doc",
			content: [
				p("Article title"),
				{ type: BLOCK_PROPERTY, attrs: { bind: "first" }, content: [p("First block")] },
				p("Template divider"),
				{ type: BLOCK_PROPERTY, attrs: { bind: "second" }, content: [p("Second block")] },
			],
		});

		const beforeJson = editor.getJSON();
		const firstPos = findTextPos(editor, "First block");
		const secondPos = findTextPos(editor, "Second block");

		editor.commands.setTextSelection({ from: firstPos.from + 2, to: secondPos.from + 3 });
		editor.commands.deleteSelection();

		expect(editor.getJSON()).toEqual(beforeJson);
	});

	test("rejects typing replacement over selection crossing block-property boundary", () => {
		editor = createTemplateEditor({
			type: "doc",
			content: [
				p("Article title"),
				{ type: BLOCK_PROPERTY, attrs: { bind: "body" }, content: [p("User text")] },
				p("Template text after"),
			],
		});

		const beforeJson = editor.getJSON();
		const userPos = findTextPos(editor, "User text");
		const templatePos = findTextPos(editor, "Template text after");

		editor.view.dispatch(editor.state.tr.insertText("X", userPos.from, templatePos.from + 4));

		expect(editor.getJSON()).toEqual(beforeJson);
	});

	test("rejects deleting selection from title into template body", () => {
		editor = createTemplateEditor({
			type: "doc",
			content: [
				p("Article title"),
				p("Template body"),
				{ type: BLOCK_PROPERTY, attrs: { bind: "body" }, content: [p("User text")] },
			],
		});

		const beforeJson = editor.getJSON();
		const titlePos = findTextPos(editor, "Article title");
		const bodyPos = findTextPos(editor, "Template body");

		editor.commands.setTextSelection({ from: titlePos.from + 3, to: bodyPos.from + 4 });
		editor.commands.deleteSelection();

		expect(editor.getJSON()).toEqual(beforeJson);
	});

	test("rejects adding a mark across block-property boundary into template text", () => {
		editor = createTemplateEditor({
			type: "doc",
			content: [
				p("Article title"),
				{ type: BLOCK_PROPERTY, attrs: { bind: "body" }, content: [p("User text")] },
				p("Template text after"),
			],
		});

		const beforeJson = editor.getJSON();
		const userPos = findTextPos(editor, "User text");
		const templatePos = findTextPos(editor, "Template text after");
		const boldMark = editor.state.schema.marks.bold.create();

		editor.view.dispatch(editor.state.tr.addMark(userPos.from, templatePos.from + 4, boldMark));

		expect(editor.getJSON()).toEqual(beforeJson);
	});

	test("allows editing and deleting strictly inside block-property", () => {
		editor = createTemplateEditor({
			type: "doc",
			content: [
				p("Article title"),
				{ type: BLOCK_PROPERTY, attrs: { bind: "body" }, content: [p("User text")] },
				p("Template text after"),
			],
		});

		const userPos = findTextPos(editor, "User text");
		editor.commands.setTextSelection({ from: userPos.from, to: userPos.to });
		editor.commands.deleteSelection();
		editor.commands.insertContent("Updated");

		expect(editor.state.doc.child(1).textContent).toBe("Updated");
		expect(editor.state.doc.child(2).textContent).toBe("Template text after");
	});

	test("allows editing and deleting strictly inside block-field", () => {
		editor = createTemplateEditor({
			type: "doc",
			content: [
				p("Article title"),
				{ type: BLOCK_FIELD, attrs: { bind: "field-1" }, content: [p("Field text")] },
				p("Template text after"),
			],
		});

		const fieldPos = findTextPos(editor, "Field text");
		editor.commands.setTextSelection({ from: fieldPos.from, to: fieldPos.to });
		editor.commands.deleteSelection();
		editor.commands.insertContent("New field");

		expect(editor.state.doc.child(1).textContent).toBe("New field");
		expect(editor.state.doc.child(2).textContent).toBe("Template text after");
	});

	test("allows editing inside title", () => {
		editor = createTemplateEditor({
			type: "doc",
			content: [p("Article title"), { type: BLOCK_PROPERTY, attrs: { bind: "body" }, content: [p("User text")] }],
		});

		const titlePos = findTextPos(editor, "Article title");
		editor.commands.setTextSelection({ from: titlePos.from, to: titlePos.to });
		editor.commands.deleteSelection();
		editor.commands.insertContent("Renamed");

		expect(editor.state.doc.firstChild?.textContent).toBe("Renamed");
	});

	test("isTemplateEditableBlock returns false when selection ends at start of next template paragraph", () => {
		editor = createTemplateEditor({
			type: "doc",
			content: [
				p("Article title"),
				{ type: BLOCK_PROPERTY, attrs: { bind: "body" }, content: [p("User text")] },
				p("Template text after"),
			],
		});

		const userPos = findTextPos(editor, "User text");
		const templatePos = findTextPos(editor, "Template text after");
		const crossingSelection = TextSelection.create(editor.state.doc, userPos.from, templatePos.from);

		expect(isTemplateEditableBlock(crossingSelection)).toBe(false);
	});
});
