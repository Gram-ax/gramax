/** biome-ignore-all lint/style/useNamingConvention: __esModule is the jest default-export mock convention */
import { act, renderHook, waitFor } from "@testing-library/react";

let resolveComments: (value: unknown) => void = () => undefined;
jest.mock("@ext/git/core/Diff/logic/commentsDiff/useCommentsDiff", () => ({
	__esModule: true,
	default: () => () => new Promise((resolve) => (resolveComments = resolve)),
}));
const mockCommentLines = jest.fn(() => [] as unknown[]);
jest.mock("@ext/git/core/Diff/logic/commentsDiff/getCommentDiffLines", () => ({
	__esModule: true,
	default: () => mockCommentLines(),
}));
const mockFetch = jest.fn();
jest.mock("@core-ui/ApiServices/FetchService", () => ({
	__esModule: true,
	default: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));
const mockApiUrlCreator = { getVersionControlDiffItemContentUrl: jest.fn(() => "/diff") };
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => mockApiUrlCreator,
}));
let mockCatalogProps: { name?: string; basePath?: string } | undefined;
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: { data: typeof mockCatalogProps }) => unknown) =>
		selector({ data: mockCatalogProps }),
}));
const mockGetArticleContextData = jest.fn((_props?: unknown) => ({
	articleProps: null,
	catalogProps: null,
	apiUrlCreator: null,
	isLoading: false,
	loadFailed: false,
}));
jest.mock("@core-ui/ScopedContextWrapper/useGetArticleContextData", () => ({
	__esModule: true,
	default: (props: unknown) => mockGetArticleContextData(props),
}));
const mockGetReactNodeRenderers = jest.fn((options?: unknown) => ({ renderers: options }));
jest.mock("@ext/git/core/Diff/logic/getReactNodeRenderers", () => ({
	getReactNodeRenderers: (options?: unknown) => mockGetReactNodeRenderers(options),
}));

import useDiff from "@ext/git/core/Diff/logic/hooks/useDiff";
import useProviderItemDiff from "@ext/git/core/Diff/logic/hooks/useProviderItemDiff";
import { onlyChangesKey } from "@ext/git/core/Diff/logic/onlyChanges";
import DocCreator from "@ext/git/core/Diff/logic/test/utils/DocCreator";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import { CommentEditorEventsContext } from "@ext/markdown/elements/comment/edit/logic/CommentEditorProvider";
import type { JSONContent } from "@tiptap/core";
import type { Editor } from "@tiptap/react";
import { Node } from "prosemirror-model";
import { EditorState, type Transaction } from "prosemirror-state";
import { createElement, type ReactNode } from "react";

const schema = getSchema();
const doc = (content: JSONContent[]) => Node.fromJSON(schema, { type: "doc", content });

const mainEditor = (state: EditorState) => {
	const dispatch = jest.fn();
	const commands = {
		updateMovedMarkers: jest.fn(),
		updateDiffLinesModel: jest.fn(),
		updateDiffChanges: jest.fn(),
		updateDiffContext: jest.fn(),
		setDiffEnabled: jest.fn(),
	};
	const chain = () => {
		const tr = editor.state.tr;
		const api: Record<string, (...args: never[]) => unknown> = {};
		const step = (record: (arg: unknown) => void) => (arg: unknown) => {
			record(arg);
			return api;
		};
		Object.assign(api, {
			updateMovedMarkers: step(commands.updateMovedMarkers),
			updateDiffLinesModel: step(commands.updateDiffLinesModel),
			updateDiffChanges: step(commands.updateDiffChanges),
			command: step((fn) => (fn as (props: { tr: Transaction }) => boolean)({ tr })),
			run: () => {
				dispatch(tr);
				return true;
			},
		});
		return api;
	};
	const editor = {
		schema,
		state,
		view: { dispatch, state },
		storage: { diff: { changes: [] } },
		commands,
		chain,
		on: jest.fn(),
		off: jest.fn(),
		isDestroyed: false,
	};
	return { editor: editor as unknown as Editor, commands, dispatch };
};

const before = doc([DocCreator.p("Заголовок"), DocCreator.p("Первый."), DocCreator.p("Второй.")]);
const after = doc([DocCreator.p("Заголовок"), DocCreator.p("Первый.")]);
const events = { on: jest.fn(() => Symbol("token")), off: jest.fn() };
const wrapper = ({ children }: { children: ReactNode }) =>
	createElement(CommentEditorEventsContext.Provider, { value: events as never }, children);
const apiUrlCreator = {} as never;

describe("useDiff on a baseline document", () => {
	it("publishes an added list item without a comments provider", () => {
		const item = (text: string) => DocCreator.listItem(DocCreator.p(text));
		const before = doc([DocCreator.p("Title"), DocCreator.bulletList(item("Existing"))]);
		const after = doc([DocCreator.p("Title"), DocCreator.bulletList(item("Existing"), item("123"), item(""))]);
		const main = mainEditor(EditorState.create({ schema, doc: after }));

		const { unmount } = renderHook(() =>
			useDiff({
				newEditor: main.editor,
				baseline: () => before,
				newApiUrlCreator: apiUrlCreator,
				oldApiUrlCreator: null,
			}),
		);

		expect(main.commands.updateDiffLinesModel).toHaveBeenCalledWith([
			{ type: "added", pos: { from: expect.any(Number), to: expect.any(Number) } },
			{ type: "added", pos: { from: expect.any(Number), to: expect.any(Number) } },
		]);
		expect(main.editor.on).toHaveBeenCalledWith("transaction", expect.any(Function));
		unmount();
		expect(main.editor.off).toHaveBeenCalledWith("transaction", expect.any(Function));
	});

	it("publishes bars, markers, changes and stops to the editor", async () => {
		const main = mainEditor(EditorState.create({ schema, doc: after }));

		renderHook(
			() =>
				useDiff({
					newEditor: main.editor,
					baseline: () => before,
					newApiUrlCreator: apiUrlCreator,
					oldApiUrlCreator: apiUrlCreator,
				}),
			{ wrapper },
		);

		await waitFor(() => expect(main.commands.updateDiffLinesModel).toHaveBeenCalledTimes(1));
		resolveComments(null);
		await waitFor(() => expect(main.commands.updateDiffLinesModel).toHaveBeenCalledTimes(2));

		expect(main.commands.updateMovedMarkers).toHaveBeenCalledTimes(1);
		expect(main.dispatch).toHaveBeenCalledTimes(1);
		const changes = main.commands.updateDiffChanges.mock.calls[0][0];
		expect(changes.map((change: { type: string }) => change.type)).toContain("deleted");

		const tr: Transaction = main.dispatch.mock.calls[0][0];
		const meta = tr.getMeta(onlyChangesKey);
		expect(meta.type).toBe("model");
		expect(meta.stops).toEqual([{ pos: expect.any(Number), isDeleted: true, order: expect.any(Number) }]);
	});

	it("drops a comments answer that arrives after the subscription is gone", async () => {
		const main = mainEditor(EditorState.create({ schema, doc: after }));

		const { unmount } = renderHook(
			() =>
				useDiff({
					newEditor: main.editor,
					baseline: () => before,
					newApiUrlCreator: apiUrlCreator,
					oldApiUrlCreator: apiUrlCreator,
				}),
			{ wrapper },
		);

		await waitFor(() => expect(main.commands.updateDiffLinesModel).toHaveBeenCalledTimes(1));
		unmount();
		resolveComments(null);
		await new Promise((resolve) => setTimeout(resolve, 20));

		expect(main.commands.updateDiffLinesModel).toHaveBeenCalledTimes(1);
	});

	it("skips comments without the old api url creator", async () => {
		const main = mainEditor(EditorState.create({ schema, doc: after }));

		renderHook(
			() =>
				useDiff({
					newEditor: main.editor,
					baseline: () => before,
					newApiUrlCreator: apiUrlCreator,
					oldApiUrlCreator: null,
				}),
			{ wrapper },
		);

		await waitFor(() => expect(main.commands.updateDiffLinesModel).toHaveBeenCalledTimes(1));
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(main.commands.updateDiffLinesModel).toHaveBeenCalledTimes(1);
	});

	it("keeps the last comment bars in the next model until comments are fetched again", async () => {
		const main = mainEditor(EditorState.create({ schema, doc: after }));
		const commentLine = { type: "comment", pos: { from: 1, to: 2 }, comments: [] };
		mockCommentLines.mockReturnValueOnce([commentLine]);

		renderHook(
			() =>
				useDiff({
					newEditor: main.editor,
					baseline: () => before,
					newApiUrlCreator: apiUrlCreator,
					oldApiUrlCreator: apiUrlCreator,
				}),
			{ wrapper },
		);

		await waitFor(() => expect(main.commands.updateDiffLinesModel).toHaveBeenCalledTimes(1));
		resolveComments(null);
		await waitFor(() => expect(main.commands.updateDiffLinesModel).toHaveBeenCalledTimes(2));

		const onTransaction = (main.editor.on as jest.Mock).mock.calls[0][1];
		(main.editor.storage.diff as { changes: unknown }).changes = [];
		onTransaction();

		expect(main.commands.updateDiffLinesModel).toHaveBeenCalledTimes(3);
		expect(main.commands.updateDiffLinesModel.mock.calls[2][0]).toContainEqual(commentLine);
	});
});

describe("provider item diff lines", () => {
	beforeEach(() => {
		mockCatalogProps = undefined;
		mockApiUrlCreator.getVersionControlDiffItemContentUrl.mockClear();
		mockGetArticleContextData.mockReset().mockReturnValue({
			articleProps: null,
			catalogProps: null,
			apiUrlCreator: null,
			isLoading: false,
			loadFailed: false,
		});
		mockGetReactNodeRenderers.mockClear();
	});

	it("builds the lines from the published baseline and clears them when disabled", async () => {
		const before = doc([
			DocCreator.p("Title"),
			DocCreator.bulletList(DocCreator.listItem(DocCreator.p("Existing"))),
		]);
		const after = doc([
			DocCreator.p("Title"),
			DocCreator.bulletList(
				DocCreator.listItem(DocCreator.p("Existing")),
				DocCreator.listItem(DocCreator.p("123")),
			),
		]);
		const main = mainEditor(EditorState.create({ schema, doc: after }));
		const updateDiffOptions = jest.fn();
		mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ tree: before.toJSON() }) });

		const { rerender } = renderHook(
			({ enabled }) =>
				useProviderItemDiff({
					editor: main.editor,
					enabled,
					path: ".gramax/snippets/test.md",
					updateDiffOptions,
				}),
			{ initialProps: { enabled: true } },
		);

		await waitFor(() =>
			expect(main.commands.updateDiffLinesModel).toHaveBeenCalledWith([
				{ type: "added", pos: { from: expect.any(Number), to: expect.any(Number) } },
			]),
		);
		expect(mockApiUrlCreator.getVersionControlDiffItemContentUrl).toHaveBeenCalledWith(
			"HEAD",
			".gramax/snippets/test.md",
			false,
		);
		expect(main.commands.updateDiffContext).toHaveBeenCalledWith({
			articlePath: ".gramax/snippets/test.md",
			oldScope: "HEAD",
			newScope: null,
		});

		rerender({ enabled: false });
		expect(main.commands.updateDiffLinesModel).toHaveBeenLastCalledWith([]);
		expect(main.commands.updateDiffChanges).toHaveBeenLastCalledWith([]);
		expect(updateDiffOptions).toHaveBeenLastCalledWith({ enabled: false, baseline: undefined });
	});

	it("passes the HEAD scoped context to deleted node renderers for published provider items", async () => {
		mockCatalogProps = { name: "iek-disconnectors", basePath: "iek-disconnectors" };
		const oldApiUrlCreator = { scoped: true };
		const oldCatalogProps = { name: "iek-disconnectors:commit-abc" };
		mockGetArticleContextData.mockReturnValue({
			articleProps: { ref: { path: "iek-disconnectors:commit-abc/.gramax/fragments/dims.md" } },
			catalogProps: oldCatalogProps,
			apiUrlCreator: oldApiUrlCreator,
			isLoading: false,
			loadFailed: false,
		});

		const before = doc([DocCreator.p("Title"), DocCreator.p("Old")]);
		const after = doc([DocCreator.p("Title"), DocCreator.p("New")]);
		const main = mainEditor(EditorState.create({ schema, doc: after }));
		const updateDiffOptions = jest.fn();
		mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ tree: before.toJSON() }) });

		renderHook(() =>
			useProviderItemDiff({
				editor: main.editor,
				enabled: true,
				path: ".gramax/fragments/dims.md",
				updateDiffOptions,
			}),
		);

		await waitFor(() =>
			expect(updateDiffOptions).toHaveBeenCalledWith(
				expect.objectContaining({
					enabled: true,
					react: {
						renderers: { oldContext: { apiUrlCreator: oldApiUrlCreator, catalogProps: oldCatalogProps } },
					},
				}),
			),
		);
		expect(mockGetArticleContextData).toHaveBeenLastCalledWith({
			articlePath: "iek-disconnectors/.gramax/fragments/dims.md",
			catalogName: "iek-disconnectors",
			scope: "HEAD",
		});
		expect(main.commands.updateDiffContext).toHaveBeenCalledWith({
			articlePath: "iek-disconnectors/.gramax/fragments/dims.md",
			oldScope: "HEAD",
			newScope: null,
		});
	});

	it("leaves diff disabled for an unpublished provider item without requesting HEAD context", async () => {
		mockCatalogProps = { name: "iek-disconnectors", basePath: "iek-disconnectors" };
		const after = doc([DocCreator.p("New drawing"), { type: "html", attrs: { content: "<svg />" } }]);
		const main = mainEditor(EditorState.create({ schema, doc: after }));
		const updateDiffOptions = jest.fn();
		const json = jest.fn(async () => ({ content: "", tree: null }));
		mockFetch.mockResolvedValueOnce({ ok: true, json });

		renderHook(() =>
			useProviderItemDiff({
				editor: main.editor,
				enabled: true,
				path: ".gramax/fragments/new-drawing.md",
				updateDiffOptions,
			}),
		);

		await waitFor(() => expect(json).toHaveBeenCalled());
		await act(async () => {
			await Promise.resolve();
		});
		expect(updateDiffOptions).not.toHaveBeenCalled();
		expect(main.commands.updateDiffLinesModel).not.toHaveBeenCalled();
		expect(mockGetArticleContextData).toHaveBeenLastCalledWith({
			articlePath: null,
			catalogName: null,
			scope: undefined,
		});
	});

	it("shuts down diff when switching from a published item to an unpublished item", async () => {
		mockCatalogProps = { name: "iek-disconnectors", basePath: "iek-disconnectors" };
		const before = doc([DocCreator.p("Title"), DocCreator.p("Old")]);
		const after = doc([DocCreator.p("Title"), DocCreator.p("New")]);
		const main = mainEditor(EditorState.create({ schema, doc: after }));
		const updateDiffOptions = jest.fn();
		const unpublishedJson = jest.fn(async () => ({ content: "", tree: null }));
		mockFetch
			.mockResolvedValueOnce({ ok: true, json: async () => ({ tree: before.toJSON() }) })
			.mockResolvedValueOnce({ ok: true, json: unpublishedJson });

		const { rerender } = renderHook(
			({ path }) =>
				useProviderItemDiff({
					editor: main.editor,
					enabled: true,
					path,
					updateDiffOptions,
				}),
			{ initialProps: { path: ".gramax/fragments/dims.md" } },
		);

		await waitFor(() => expect(updateDiffOptions).toHaveBeenCalledWith(expect.objectContaining({ enabled: true })));

		rerender({ path: ".gramax/fragments/new-drawing.md" });

		await waitFor(() => expect(unpublishedJson).toHaveBeenCalled());
		await act(async () => {
			await Promise.resolve();
		});
		expect(updateDiffOptions).toHaveBeenLastCalledWith({ enabled: false, baseline: undefined });
		expect(main.commands.updateDiffLinesModel).toHaveBeenLastCalledWith([]);
	});

	it("falls back to undefined oldContext when loading HEAD context fails", async () => {
		mockCatalogProps = { name: "iek-disconnectors", basePath: "iek-disconnectors" };
		mockGetArticleContextData.mockReturnValue({
			articleProps: null,
			catalogProps: null,
			apiUrlCreator: null,
			isLoading: true,
			loadFailed: true,
		});
		const before = doc([DocCreator.p("Title"), DocCreator.p("Old")]);
		const after = doc([DocCreator.p("Title"), DocCreator.p("New")]);
		const main = mainEditor(EditorState.create({ schema, doc: after }));
		const updateDiffOptions = jest.fn();
		mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ tree: before.toJSON() }) });

		renderHook(() =>
			useProviderItemDiff({
				editor: main.editor,
				enabled: true,
				path: ".gramax/fragments/dims.md",
				updateDiffOptions,
			}),
		);

		await waitFor(() =>
			expect(updateDiffOptions).toHaveBeenCalledWith(
				expect.objectContaining({
					enabled: true,
					react: { renderers: { oldContext: undefined } },
				}),
			),
		);
	});
});
