import useGitConflictDiff from "@ext/git/core/Diff/logic/hooks/useGitConflictDiff";
import { resetLiveDiffForTests, useLiveDiffStore } from "@ext/git/core/Diff/logic/live/liveDiffStore";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/react";

const mockConflict: { data: unknown } = { data: null };
jest.mock("@ext/git/core/GitConflict/components/articleConflictContext", () => ({
	useArticleConflict: () => mockConflict,
}));
jest.mock("tippy.js", () =>
	jest.fn((_target: HTMLElement, options: { content: HTMLElement }) => {
		globalThis.document.body.append(options.content);
		return {
			destroy: () => options.content.remove(),
			popperInstance: { update: jest.fn() },
			show: jest.fn(),
		};
	}),
);

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const conflict = {
	type: "gitConflict",
	attrs: { raw: "conflict", resolution: null },
	content: [
		{
			type: "gitConflictMineSide",
			attrs: { kind: "mine", label: "HEAD", raw: "Mine", author: null, date: null },
			content: [paragraph("Mine")],
		},
		{
			type: "gitConflictIncomingSide",
			attrs: { kind: "incoming", label: "main", raw: "Incoming", author: null, date: null },
			content: [paragraph("Incoming")],
		},
	],
};

const createEditorStub = () => {
	const schema = getSchema();
	const handlers = new Map<string, (payload?: unknown) => void>();
	const dom = document.createElement("div");
	const conflictDom = document.createElement("div");
	const updateDiffLinesModel = jest.fn();
	const dispatch = jest.fn();
	let viewAvailable = true;
	const editor = {
		isDestroyed: false,
		registerPlugin: jest.fn(),
		unregisterPlugin: jest.fn(),
		commands: { updateDiffLinesModel },
		state: {
			doc: schema.nodeFromJSON({ type: "doc", content: [paragraph("Empty")] }),
			tr: { setMeta: () => ({}) },
		},
		on: jest.fn((event: string, handler: (payload?: unknown) => void) => handlers.set(event, handler)),
		off: jest.fn((event: string) => handlers.delete(event)),
		get view() {
			if (!viewAvailable) throw new Error("view is unavailable");
			return { dispatch, dom, nodeDOM: () => conflictDom };
		},
	} as unknown as Editor;
	return {
		destroy: () => {
			(editor as unknown as { isDestroyed: boolean }).isDestroyed = true;
			viewAvailable = false;
		},
		editor,
		handlers,
		replaceWithConflict: () => {
			(editor as unknown as { state: { doc: ReturnType<typeof schema.nodeFromJSON> } }).state.doc =
				schema.nodeFromJSON({
					type: "doc",
					content: [conflict],
				});
		},
		updateDiffLinesModel,
	};
};

const conflictLines = (model: jest.Mock) =>
	model.mock.calls.flatMap(([lines]: [{ type: string }[]]) => lines).filter((line) => line.type === "conflict");

describe("useGitConflictDiff", () => {
	// The title is not a node and has no region in the document: it reaches the margin as a line of
	// its own, decided by name.
	test("puts a disputed title on the gutter beside the title itself", async () => {
		mockConflict.data = {
			disputes: [{ incoming: "Their title", key: "title", mine: "My title" }],
			incomingCommit: { authorName: "Author", timestamp: 0 },
		};
		const stub = createEditorStub();
		renderHook(() => useGitConflictDiff(stub.editor));

		await waitFor(() => expect(conflictLines(stub.updateDiffLinesModel)).toHaveLength(1));
		expect(conflictLines(stub.updateDiffLinesModel)[0]).toMatchObject({ property: "title" });
		mockConflict.data = null;
	});

	beforeEach(() => {
		resetLiveDiffForTests();
		jest.clearAllMocks();
		// Set inside the tests that need it. A `waitFor` that times out would otherwise leave it set,
		// and every later test in the file would see an article-level dispute it never asked for.
		mockConflict.data = null;
	});

	test("puts the conflict on the gutter when the editor document is replaced without an update event", async () => {
		const stub = createEditorStub();
		renderHook(() => useGitConflictDiff(stub.editor));
		stub.replaceWithConflict();

		act(() => {
			stub.handlers.get("transaction")?.({
				transaction: { docChanged: false, getMeta: (key: string) => key === "article-document-replaced" },
			});
		});

		await waitFor(() => expect(conflictLines(stub.updateDiffLinesModel)).toHaveLength(1));
	});

	// One margin model per editor: until the comparison session is up, this component is the one
	// driving the conflict stripe, or the article would carry no mark at all.
	test("keeps the conflict stripe until live diff is ready", async () => {
		const stub = createEditorStub();
		stub.replaceWithConflict();
		useLiveDiffStore.setState({
			session: {
				apiUrlCreator: null,
				articlePath: "catalog/article.md",
				catalogName: "catalog",
				id: 1,
				key: "catalog|catalog/article.md||HEAD",
				oldScope: "HEAD",
				path: "/catalog/article",
				router: null,
				status: "loading",
				view: "wysiwyg",
			},
		});

		renderHook(() => useGitConflictDiff(stub.editor));

		await waitFor(() => expect(conflictLines(stub.updateDiffLinesModel)).toHaveLength(1));
	});

	test("hands the gutter over to the comparison session instead of publishing twice", () => {
		const stub = createEditorStub();
		stub.replaceWithConflict();
		useLiveDiffStore.setState({
			session: {
				apiUrlCreator: null,
				articlePath: "catalog/article.md",
				catalogName: "catalog",
				id: 1,
				key: "catalog|catalog/article.md||HEAD",
				oldScope: "HEAD",
				path: "/catalog/article",
				router: null,
				status: "on",
				view: "wysiwyg",
			},
		});

		renderHook(() => useGitConflictDiff(stub.editor));

		expect(stub.updateDiffLinesModel).not.toHaveBeenCalled();
	});

	test("names the incoming author on a body conflict whose node lost its metadata", async () => {
		mockConflict.data = {
			disputes: [],
			incomingCommit: { authorName: "Ekaterina Pavlova", timestamp: 1789387200 },
		};
		const stub = createEditorStub();
		stub.replaceWithConflict();
		renderHook(() => useGitConflictDiff(stub.editor));

		await waitFor(() => expect(conflictLines(stub.updateDiffLinesModel)).toHaveLength(1));
		expect(conflictLines(stub.updateDiffLinesModel)[0]).toMatchObject({
			conflict: { incoming: { author: "Ekaterina Pavlova", date: "2026-09-14T12:00:00.000Z" } },
		});
		mockConflict.data = null;
	});

	test("does not access the editor view while unmounting a destroyed editor", () => {
		const stub = createEditorStub();
		stub.replaceWithConflict();
		const view = renderHook(() => useGitConflictDiff(stub.editor));
		stub.destroy();

		expect(() => view.unmount()).not.toThrow();
	});
});
