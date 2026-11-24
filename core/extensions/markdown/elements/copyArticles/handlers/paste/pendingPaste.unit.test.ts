import {
	cancelPendingPaste,
	finishPendingPaste,
	mapPendingPaste,
	startPendingPaste,
} from "@ext/markdown/elements/copyArticles/handlers/paste/pendingPaste";
import { Schema } from "@tiptap/pm/model";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

const schema = new Schema({
	nodes: { doc: { content: "paragraph+" }, paragraph: { content: "text*" }, text: {} },
});

/** Just enough of a view: the pending pastes read its state and key on its identity. */
const viewAt = (text: string, caret: number) => {
	const doc = schema.nodes.doc.create(null, schema.nodes.paragraph.create(null, schema.text(text)));
	const state = EditorState.create({ doc, selection: TextSelection.create(doc, caret) });
	return { state } as unknown as EditorView & { state: EditorState };
};

describe("Pastes waiting for their files", () => {
	test("land where they were made, mapped over typing done meanwhile", () => {
		const view = viewAt("hello", 6);
		const pending = startPendingPaste(view);

		const typing = view.state.tr.insertText("xx", 1);
		mapPendingPaste(view, [typing]);

		expect(pending.bookmark.resolve(typing.doc).from).toBe(8);
	});

	test("undo takes back the latest of two, then the earlier one, before anything else", () => {
		const view = viewAt("hello", 1);
		const first = startPendingPaste(view);
		const second = startPendingPaste(view);

		expect(cancelPendingPaste(view)).toBe(true);
		expect([first.cancelled, second.cancelled]).toEqual([false, true]);
		expect(cancelPendingPaste(view)).toBe(true);
		expect(first.cancelled).toBe(true);
		expect(cancelPendingPaste(view)).toBe(false);
	});

	test("a finished paste is no longer taken back by undo", () => {
		const view = viewAt("hello", 1);
		finishPendingPaste(view, startPendingPaste(view));

		expect(cancelPendingPaste(view)).toBe(false);
	});

	test("are dropped when the whole document is swapped under them", () => {
		const view = viewAt("hello", 1);
		const pending = startPendingPaste(view);

		mapPendingPaste(view, [view.state.tr.setMeta("article-document-replaced", true)]);

		expect(pending.cancelled).toBe(true);
	});

	test("undo skips a paste already dropped by a document swap", () => {
		const view = viewAt("hello", 1);
		const earlier = startPendingPaste(view);
		startPendingPaste(view);
		mapPendingPaste(view, [view.state.tr.setMeta("article-document-replaced", true)]);

		expect(cancelPendingPaste(view)).toBe(false);
		expect(earlier.cancelled).toBe(true);
	});
});
