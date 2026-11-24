import Paragraph from "@ext/markdown/elements/paragraph/edit/model/paragraph";
import { render, waitFor } from "@testing-library/react";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { Editor, EditorContent } from "@tiptap/react";
import { createElement } from "react";
import { GitConflict, GitConflictBaseSide, GitConflictIncomingSide, GitConflictMineSide } from "./gitConflict";

const conflict = {
	type: "gitConflict",
	attrs: { raw: "<<<<<<< HEAD\nMine\n=======\nIncoming\n>>>>>>> main\n", resolution: null },
	content: [
		{
			type: "gitConflictMineSide",
			attrs: { kind: "mine", label: "HEAD", raw: "Mine\n", author: null, date: null },
			content: [{ type: "paragraph", content: [{ type: "text", text: "Mine" }] }],
		},
		{
			type: "gitConflictIncomingSide",
			attrs: { kind: "incoming", label: "main", raw: "Incoming\n", author: null, date: null },
			content: [{ type: "paragraph", content: [{ type: "text", text: "Incoming" }] }],
		},
	],
};

const createEditor = () =>
	new Editor({
		content: {
			type: "doc",
			content: [conflict, { type: "paragraph", content: [{ type: "text", text: "After" }] }],
		},
		extensions: [
			Document,
			Paragraph,
			Text,
			GitConflict,
			GitConflictMineSide,
			GitConflictBaseSide,
			GitConflictIncomingSide,
		],
	});

describe("GitConflict raw source", () => {
	test("keeps the stored incoming side inside the hidden conflict content", async () => {
		const editor = createEditor();
		const view = render(createElement(EditorContent, { editor }));

		await waitFor(() => {
			const incomingSide = view.container.querySelector('[data-git-conflict-side="incoming"]');
			expect(incomingSide?.matches('.git-conflict__content [data-git-conflict-side="incoming"]')).toBe(true);
		});
		view.unmount();
		editor.destroy();
	});

	test("clears the raw marker snapshot when the editable side changes", () => {
		const editor = createEditor();

		editor.view.dispatch(editor.state.tr.insertText("!", 4));

		expect(editor.state.doc.firstChild?.attrs.raw).toBe("");
		editor.destroy();
	});

	// The formatter writes a side's own snapshot back verbatim, so a side that keeps one after being
	// edited discards what was typed into it.
	test("clears the snapshot of the side that was edited", () => {
		const editor = createEditor();

		editor.view.dispatch(editor.state.tr.insertText("!", 4));

		expect(editor.state.doc.firstChild?.child(0).attrs.raw).toBe("");
		expect(editor.state.doc.firstChild?.child(1).attrs.raw).toBe("Incoming\n");
		editor.destroy();
	});

	test("keeps the raw marker snapshot when content outside the conflict changes", () => {
		const editor = createEditor();
		const afterParagraph = editor.state.doc.firstChild?.nodeSize ?? 0;

		editor.view.dispatch(editor.state.tr.insertText("!", afterParagraph + 2));

		expect(editor.state.doc.firstChild?.attrs.raw).toContain("<<<<<<< HEAD");
		editor.destroy();
	});

	test("tracks the edited conflict when another conflict is inserted before it", () => {
		const editor = createEditor();
		const inserted = editor.schema.nodeFromJSON(conflict);
		const transaction = editor.state.tr.insert(0, inserted).insertText("!", inserted.nodeSize + 4);

		editor.view.dispatch(transaction);

		expect(editor.state.doc.child(0).attrs.raw).toContain("<<<<<<< HEAD");
		expect(editor.state.doc.child(1).attrs.raw).toBe("");
		editor.destroy();
	});

	// Editing my side until it says what the incoming one does is taking the incoming version.
	test("resolves a conflict whose sides were edited to say the same as the incoming one", () => {
		const editor = createEditor();
		const mine = editor.state.doc.firstChild!.child(0);
		const from = 1 + 1 + 1;
		editor.view.dispatch(
			editor.state.tr.replaceWith(from, from + mine.firstChild!.content.size, editor.schema.text("Incoming")),
		);

		expect(editor.state.doc.firstChild?.attrs.resolution).toBe("incoming");
		editor.destroy();
	});

	test("resolves an open conflict as mine once its text is edited in the article", () => {
		const editor = createEditor();

		editor.view.dispatch(editor.state.tr.insertText("!", 4));

		expect(editor.state.doc.firstChild?.attrs.resolution).toBe("mine");
		editor.destroy();
	});

	test("keeps the side already chosen when the text is edited afterwards", () => {
		const editor = createEditor();
		const node = editor.state.doc.firstChild!;
		editor.view.dispatch(
			editor.state.tr.setNodeMarkup(0, undefined, { ...node.attrs, resolution: "mine-incoming" }),
		);

		editor.view.dispatch(editor.state.tr.insertText("!", 4));

		expect(editor.state.doc.firstChild?.attrs.resolution).toBe("mine-incoming");
		editor.destroy();
	});

	// Another plugin's fix-up, or anything kept out of history, is not the reader answering the conflict.
	test("leaves the conflict open when the change is not the reader's", () => {
		const editor = createEditor();

		editor.view.dispatch(editor.state.tr.insertText("!", 4).setMeta("addToHistory", false));

		expect(editor.state.doc.firstChild?.attrs.resolution).toBeNull();
		editor.destroy();
	});

	test("leaves the conflict open when only the hidden incoming side changes", () => {
		const editor = createEditor();
		const incomingText = 1 + editor.state.doc.firstChild!.child(0).nodeSize + 2;

		editor.view.dispatch(editor.state.tr.insertText("!", incomingText));

		expect(editor.state.doc.firstChild?.attrs.resolution).toBeNull();
		editor.destroy();
	});
});
