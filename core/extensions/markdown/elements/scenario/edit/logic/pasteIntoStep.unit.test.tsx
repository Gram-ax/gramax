import { paste } from "@ext/markdown/elements/copyArticles/handlers/paste";
import handlePasteMarkdown from "@ext/markdown/elements/pasteMarkdown/logic/handlePasteMarkdown";
import { getEditorRunner } from "@ext/markdown/elements/scenario/edit/logic/scenarioRunnerPlugin";
import Scenario from "@ext/markdown/elements/scenario/edit/model/scenario";
import Step from "@ext/markdown/elements/scenario/edit/model/step";
import { act, render, waitFor } from "@testing-library/react";
import { Editor, type JSONContent, Node } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { Slice } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import { EditorContent } from "@tiptap/react";
import { TooltipProvider } from "@ui-kit/Tooltip";

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: { conf: { isReadOnly: false } } },
}));
jest.mock("@ui-kit/Icon", () => ({
	...jest.requireActual("@ui-kit/Icon"),
	Icon: () => null,
}));

const Paragraph = Node.create({
	name: "paragraph",
	group: "block",
	content: "inline*",
	renderHTML: () => ["p", 0],
});

const Heading = Node.create({
	name: "heading",
	group: "block",
	content: "inline*",
	addAttributes: () => ({ level: { default: 2 } }),
	renderHTML: () => ["h2", 0],
});

const paragraph = (text = ""): JSONContent => ({
	type: "paragraph",
	content: text ? [{ type: "text", text }] : [],
});
const step = (id: string, text = ""): JSONContent => ({
	type: "step",
	attrs: { id, title: id, choices: [] },
	content: [paragraph(text)],
});
const twoSteps = (firstStepText = ""): JSONContent => ({
	type: "doc",
	content: [
		paragraph("Before"),
		{ type: "scenario", content: [step("first", firstStepText), step("second", "Second step")] },
		paragraph("After"),
	],
});

const mountEditor = async (content: JSONContent) => {
	const editor = new Editor({ extensions: [Document, Paragraph, Heading, Text, Scenario, Step], content });
	render(
		<TooltipProvider>
			<EditorContent editor={editor} />
		</TooltipProvider>,
	);
	await act(async () => {});
	return editor;
};

const posOf = (editor: Editor, name: string, id?: string) => {
	let pos = -1;
	editor.state.doc.descendants((node, nodePos) => {
		if (pos < 0 && node.type.name === name && (!id || node.attrs.id === id)) pos = nodePos;
		return pos < 0;
	});
	return pos;
};

const firstStep = (editor: Editor) => editor.state.doc.nodeAt(posOf(editor, "step", "first"));

const putCaretAtEndOfFirstStep = (editor: Editor) => {
	const end = posOf(editor, "step", "first") + firstStep(editor).nodeSize - 2;
	editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, end)));
};

const stepOnView = (editor: Editor) => {
	const pos = posOf(editor, "scenario");
	return getEditorRunner(editor.state, pos, editor.state.doc.nodeAt(pos)).current;
};

const clipboardEvent = (types: Record<string, string>) =>
	({
		clipboardData: {
			items: Object.keys(types).map((type) => ({ type })),
			files: [],
			getData: (type: string) => types[type] ?? "",
		},
	}) as unknown as ClipboardEvent;

const pasteFromGramax = (editor: Editor, nodes: JSONContent[]) =>
	paste({
		view: editor.view,
		event: clipboardEvent({ "text/gramax": JSON.stringify({ data: nodes, source: {} }), "text/plain": "text" }),
		apiUrlCreator: {} as never,
		resourceService: {} as never,
		catalogProps: {} as never,
		origin: {} as never,
	});

const pasteMarkdown = (editor: Editor, text: string) =>
	act(() => handlePasteMarkdown(editor.view, clipboardEvent({ "text/plain": text }), Slice.empty));

const blockTypes = (editor: Editor) => firstStep(editor).content.content.map((node) => node.type.name);
const caretParentText = (editor: Editor) => editor.state.selection.$head.parent.textContent;

describe("Pasting into a scenario step", () => {
	test("A paste from Gramax into an empty step keeps that step on view with the caret after the pasted text", async () => {
		const editor = await mountEditor(twoSteps());
		putCaretAtEndOfFirstStep(editor);

		pasteFromGramax(editor, [paragraph("Pasted")]);
		await waitFor(() => expect(firstStep(editor).textContent).toBe("Pasted"));

		expect(stepOnView(editor)).toBe("first");
		expect(caretParentText(editor)).toBe("Pasted");
		editor.destroy();
	});

	test("Markdown pasted at the end of a step keeps that step on view with the caret after the pasted text", async () => {
		const editor = await mountEditor(twoSteps("Question"));
		putCaretAtEndOfFirstStep(editor);

		await pasteMarkdown(editor, "Pasted");

		expect(firstStep(editor).textContent).toContain("Pasted");
		expect(stepOnView(editor)).toBe("first");
		expect(caretParentText(editor)).toBe("Pasted");
		editor.destroy();
	});

	test("A markdown heading pasted into a step becomes plain text, as the toolbar allows no heading there", async () => {
		const editor = await mountEditor(twoSteps("Question"));
		putCaretAtEndOfFirstStep(editor);

		await pasteMarkdown(editor, "## Pasted heading\n\nPasted text");

		expect(firstStep(editor).textContent).toContain("Pasted heading");
		expect(blockTypes(editor)).not.toContain("heading");
		editor.destroy();
	});
});

describe("Pasting into an article outside a scenario", () => {
	test("A markdown heading stays a heading", async () => {
		const editor = await mountEditor({ type: "doc", content: [paragraph()] });
		editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 1)));

		await pasteMarkdown(editor, "## Pasted heading");

		expect(editor.state.doc.firstChild.type.name).toBe("heading");
		editor.destroy();
	});

	test("A paste from Gramax into an empty paragraph leaves the caret in the pasted text, not in the next paragraph", async () => {
		const editor = await mountEditor({ type: "doc", content: [paragraph(), paragraph("Next")] });
		editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 1)));

		pasteFromGramax(editor, [paragraph("Pasted")]);
		await waitFor(() => expect(editor.state.doc.firstChild.textContent).toBe("Pasted"));

		expect(caretParentText(editor)).toBe("Pasted");
		editor.destroy();
	});
});
