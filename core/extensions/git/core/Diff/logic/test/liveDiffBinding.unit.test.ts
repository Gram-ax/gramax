/** biome-ignore-all lint/style/useNamingConvention: __esModule is the jest default-export mock convention */
import { act, render, waitFor } from "@testing-library/react";

const mockRouter = { path: "/cat/a", query: {}, pushQuery: jest.fn(), setPreventNextPushRefresh: jest.fn() };
jest.mock("@core/Api/useRouter", () => ({ useRouter: () => mockRouter }));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = {
		getArticleDiffUrl: jest.fn(() => "article-diff"),
		getVersionControlDiffItemContentUrl: jest.fn(() => "item"),
	};
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: unknown) => unknown) => selector({ data: { name: "cat" } }),
}));
jest.mock("@core-ui/stores/DiffStore/DiffStore.provider", () => {
	const state = { diff: undefined as unknown, setDiff: jest.fn() };
	const useDiffStore = (selector: (s: typeof state) => unknown) => selector(state);
	return { useDiffStore, __state: state };
});
jest.mock("@core-ui/ContextServices/views/articleView/ArticleViewService", () => ({
	__esModule: true,
	default: { setDefaultView: jest.fn() },
}));
jest.mock("@core-ui/ScopedContextWrapper/useGetArticleContextData", () => ({
	__esModule: true,
	default: () => ({ apiUrlCreator: { old: true }, catalogProps: { name: "cat" }, isLoading: false }),
}));
jest.mock("@ext/git/core/Diff/components/DiffNavigationPanel", () => ({ __esModule: true, default: () => null }));
jest.mock("@ext/git/core/Diff/logic/getReactNodeRenderers", () => ({
	getReactNodeRenderers: () => ({ renderers: true }),
}));
jest.mock("@ext/git/core/Diff/logic/hooks/useDiff", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("@ext/git/core/Diff/logic/onlyChanges", () => ({
	setOnlyChanges: jest.fn(),
	onlyChangesKey: { key: "only" },
}));
jest.mock("@core-ui/ApiServices/FetchService", () => ({ __esModule: true, default: { fetch: jest.fn() } }));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	__esModule: true,
	default: { notify: jest.fn() },
}));
jest.mock("@ext/errorHandlers/logic/DefaultError", () => ({
	__esModule: true,
	default: class DefaultError extends Error {},
}));
jest.mock("@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService", () => ({
	__esModule: true,
	default: { addListener: jest.fn(), removeListener: jest.fn() },
}));
jest.mock("@ext/git/actions/Publish/logic/PublishEmitter", () => ({
	PublishEmitter: { events: { on: jest.fn(), off: jest.fn() } },
}));
jest.mock("@ext/git/actions/Sync/logic/SyncService", () => ({
	__esModule: true,
	default: { events: { on: jest.fn(), off: jest.fn() } },
}));
jest.mock("@ext/localization/locale/translate", () => ({ __esModule: true, default: (key: string) => key }));

import FetchService from "@core-ui/ApiServices/FetchService";
import * as diffStore from "@core-ui/stores/DiffStore/DiffStore.provider";
import LiveDiff from "@ext/git/core/Diff/components/LiveDiff";
import { resetLiveDiffForTests, useLiveDiffStore } from "@ext/git/core/Diff/logic/live/liveDiffStore";
import { setOnlyChanges } from "@ext/git/core/Diff/logic/onlyChanges";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import type { Editor } from "@tiptap/react";
import { history, undo } from "prosemirror-history";
import { Schema } from "prosemirror-model";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { createElement } from "react";

const schema = getSchema();
const articleDoc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Абзац" }] }] };
const diffState = (diffStore as unknown as { __state: { diff: unknown; setDiff: jest.Mock } }).__state;

const fakeEditor = () => {
	const commands = {
		updateDiffContext: jest.fn(),
		setDiffEnabled: jest.fn(),
		updateDiffLinesModel: jest.fn(),
		updateMovedMarkers: jest.fn(),
		updateDiffChanges: jest.fn(),
	};
	const editor = {
		isDestroyed: false,
		schema,
		commands,
		view: { dispatch: jest.fn() },
		state: { tr: { setMeta: jest.fn(() => "tr") }, doc: schema.nodeFromJSON(articleDoc) },
		getJSON: () => articleDoc,
	};
	return { editor: editor as unknown as Editor, commands };
};

const swapProps = () => ({ flushUpdate: jest.fn(async () => undefined), setForeignContent: jest.fn() });

const session = (status: "on" | "loading", path = "/cat/a") => ({
	id: 1,
	key: "cat|cat/a.md||HEAD",
	view: "wysiwyg" as const,
	catalogName: "cat",
	articlePath: "cat/a.md",
	oldScope: "HEAD",
	path,
	status,
	data: {
		sideBarData: {
			pathname: "/cat/a",
			isResource: false,
			data: { status: FileStatus.rename, filePath: { path: "a.md", oldPath: "old.md" } },
		},
		scope: null,
		oldScope: "HEAD",
	},
	baseline: { tree: articleDoc },
});

beforeEach(() => {
	resetLiveDiffForTests();
	window.history.pushState({}, "", "/cat/a");
	diffState.diff = undefined;
	diffState.setDiff.mockClear();
	(FetchService.fetch as jest.Mock).mockReset();
});

describe("LiveDiff", () => {
	it("switches the library on with the old context and off with the full shutdown list", () => {
		const { editor, commands } = fakeEditor();
		const updateDiffOptions = jest.fn();
		render(createElement(LiveDiff, { articlePath: "cat/a.md", editor, updateDiffOptions, ...swapProps() }));

		expect(updateDiffOptions).not.toHaveBeenCalled();

		act(() => useLiveDiffStore.setState({ session: session("on") as never }));

		expect(commands.updateDiffContext).toHaveBeenCalledWith({
			articlePath: "cat/old.md",
			oldScope: "HEAD",
			newScope: null,
		});
		expect(updateDiffOptions).toHaveBeenCalledWith(
			expect.objectContaining({ enabled: true, baseline: articleDoc, react: { renderers: true } }),
		);
		expect(diffState.setDiff).toHaveBeenLastCalledWith(session("on").data);

		act(() => useLiveDiffStore.setState({ session: null }));

		expect(updateDiffOptions).toHaveBeenLastCalledWith({ enabled: false, baseline: undefined });
		expect(commands.setDiffEnabled).toHaveBeenCalledWith(false);
		expect(setOnlyChanges).toHaveBeenCalledWith(editor.view, false);
		expect(commands.updateDiffLinesModel).toHaveBeenCalledWith([]);
		expect(commands.updateMovedMarkers).toHaveBeenCalledWith([]);
		expect(commands.updateDiffChanges).toHaveBeenCalledWith([]);
		expect(editor.view.dispatch).toHaveBeenCalledWith("tr");
		expect(diffState.setDiff).toHaveBeenLastCalledWith(undefined);
	});

	it("does not touch the library while the session is still loading", () => {
		const { editor, commands } = fakeEditor();
		const updateDiffOptions = jest.fn();
		render(createElement(LiveDiff, { articlePath: "cat/a.md", editor, updateDiffOptions, ...swapProps() }));

		diffState.setDiff.mockClear();
		act(() => useLiveDiffStore.setState({ session: { ...session("loading"), baseline: undefined } as never }));

		expect(commands.updateDiffContext).not.toHaveBeenCalled();
		expect(updateDiffOptions).not.toHaveBeenCalled();
		expect(diffState.setDiff).not.toHaveBeenCalled();
	});

	it("opens the session from the page data when the address already carries the mode", async () => {
		diffState.diff = session("on").data;
		(FetchService.fetch as jest.Mock).mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: async () => ({ content: "", tree: articleDoc }),
		});
		const { editor, commands } = fakeEditor();
		const updateDiffOptions = jest.fn();

		await act(async () => {
			render(createElement(LiveDiff, { articlePath: "cat/a.md", editor, updateDiffOptions, ...swapProps() }));
		});

		expect(FetchService.fetch).toHaveBeenCalledTimes(1);
		expect(useLiveDiffStore.getState().session?.status).toBe("on");
		expect(commands.updateDiffContext).toHaveBeenCalledWith({
			articlePath: "cat/old.md",
			oldScope: "HEAD",
			newScope: null,
		});
		expect(updateDiffOptions).toHaveBeenCalledWith(
			expect.objectContaining({ enabled: true, baseline: articleDoc }),
		);
	});
});

describe("LiveDiff by link", () => {
	it("keeps the page's diff in the store while the old side is loading", async () => {
		diffState.diff = session("on").data;
		let finish: (value: unknown) => void = () => undefined;
		(FetchService.fetch as jest.Mock).mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					finish = resolve;
				}),
		);
		const { editor } = fakeEditor();
		await act(async () => {
			render(
				createElement(LiveDiff, {
					articlePath: "cat/a.md",
					editor,
					updateDiffOptions: jest.fn(),
					...swapProps(),
				}),
			);
		});

		expect(useLiveDiffStore.getState().session?.status).toBe("loading");
		expect(diffState.setDiff).not.toHaveBeenCalledWith(undefined);

		await act(async () => {
			finish({ ok: true, status: 200, json: async () => ({ content: "", tree: articleDoc }) });
		});
		expect(useLiveDiffStore.getState().session?.status).toBe("on");
		expect(diffState.setDiff).toHaveBeenLastCalledWith(session("on").data);
	});

	it("clears the page's diff when the loading is cancelled before the old side arrived", async () => {
		diffState.diff = session("on").data;
		(FetchService.fetch as jest.Mock).mockImplementationOnce(() => new Promise(() => undefined));
		const { editor } = fakeEditor();
		await act(async () => {
			render(
				createElement(LiveDiff, {
					articlePath: "cat/a.md",
					editor,
					updateDiffOptions: jest.fn(),
					...swapProps(),
				}),
			);
		});
		expect(useLiveDiffStore.getState().session?.status).toBe("loading");
		expect(diffState.setDiff).not.toHaveBeenCalled();

		act(() => useLiveDiffStore.setState({ session: null }));
		expect(diffState.setDiff).toHaveBeenLastCalledWith(undefined);
	});
});

describe("LiveDiff on navigation", () => {
	it("closes a session opened on another route", () => {
		const { editor } = fakeEditor();
		act(() => useLiveDiffStore.setState({ session: session("on", "/cat/other") as never }));
		render(
			createElement(LiveDiff, { articlePath: "cat/a.md", editor, updateDiffOptions: jest.fn(), ...swapProps() }),
		);
		expect(useLiveDiffStore.getState().session).toBeNull();
	});
});

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const workTree = { type: "doc", content: [paragraph("Заголовок"), paragraph("Рабочая копия")] };
const revisionTree = { type: "doc", content: [paragraph("Заголовок"), paragraph("Ревизия")] };

// Tiptap's schema has no `toDOM`, so a real `EditorView` needs its own minimal schema.
const domSchema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: { content: "inline*", group: "block", toDOM: () => ["p", 0] },
		text: { group: "inline" },
	},
});

const realEditor = () => {
	const schema = domSchema;
	const state = EditorState.create({ doc: schema.nodeFromJSON(workTree), plugins: [history()] });
	const view = new EditorView(document.createElement("div"), { state });
	const commands = {
		updateDiffContext: jest.fn(),
		setDiffEnabled: jest.fn(),
		updateDiffLinesModel: jest.fn(),
		updateMovedMarkers: jest.fn(),
		updateDiffChanges: jest.fn(),
	};
	const editor = {
		isDestroyed: false,
		isEditable: true,
		schema,
		commands,
		view,
		get state() {
			return view.state;
		},
		getJSON: () => view.state.doc.toJSON(),
		setEditable: jest.fn((editable: boolean) => {
			editor.isEditable = editable;
		}),
	};
	const type = (text: string) => view.dispatch(view.state.tr.insertText(text, view.state.doc.content.size - 1));
	const text = () => view.state.doc.textContent;
	return { editor: editor as unknown as Editor, view, type, text, commands };
};

const revisionSession = (id: number, tree = revisionTree, baseline: unknown = { tree: articleDoc }) => ({
	...session("on"),
	id,
	key: `cat|cat/a.md|commit-${id}|commit-p`,
	scope: `commit-${id}`,
	oldScope: "commit-p",
	baseline,
	revision: { content: "", tree: tree },
});

describe("LiveDiff revision", () => {
	it("swaps the editor state after flushing the pending save, and brings the working copy back with its undo history", async () => {
		const { editor, text, type } = realEditor();
		const props = swapProps();
		type("!");
		expect(text()).toBe("ЗаголовокРабочая копия!");

		render(createElement(LiveDiff, { articlePath: "cat/a.md", editor, updateDiffOptions: jest.fn(), ...props }));
		act(() => useLiveDiffStore.setState({ session: revisionSession(1) as never }));
		await waitFor(() => expect(text()).toBe("ЗаголовокРевизия"));

		expect(editor.setEditable).toHaveBeenCalledWith(false, false);
		expect(props.flushUpdate).toHaveBeenCalledTimes(1);
		const editableCall = (editor.setEditable as jest.Mock).mock.invocationCallOrder[0];
		const flushCall = props.flushUpdate.mock.invocationCallOrder[0];
		expect(editableCall).toBeLessThan(flushCall);
		expect(props.setForeignContent).toHaveBeenCalledWith(true);
		expect(editor.isEditable).toBe(false);

		act(() => useLiveDiffStore.setState({ session: null }));
		await waitFor(() => expect(text()).toBe("ЗаголовокРабочая копия!"));
		expect(editor.setEditable).toHaveBeenLastCalledWith(true, false);
		expect(props.setForeignContent).toHaveBeenLastCalledWith(false);

		expect(undo(editor.state, editor.view.dispatch)).toBe(true);
		expect(text()).toBe("ЗаголовокРабочая копия");
	});

	it("does not swap when the session went away while the save was in flight", async () => {
		const { editor, text } = realEditor();
		let finish: () => void = () => undefined;
		const props = {
			flushUpdate: jest.fn(
				() =>
					new Promise<void>((resolve) => {
						finish = resolve;
					}),
			),
			setForeignContent: jest.fn(),
		};
		render(createElement(LiveDiff, { articlePath: "cat/a.md", editor, updateDiffOptions: jest.fn(), ...props }));
		act(() => useLiveDiffStore.setState({ session: revisionSession(1) as never }));
		await waitFor(() => expect(props.flushUpdate).toHaveBeenCalled());
		expect(editor.isEditable).toBe(false);

		act(() => useLiveDiffStore.setState({ session: null }));
		await act(async () => finish());

		expect(text()).toBe("ЗаголовокРабочая копия");
		expect(editor.isEditable).toBe(true);
		expect(props.setForeignContent).toHaveBeenLastCalledWith(false);
	});

	it("switches between revisions without saving the working copy twice", async () => {
		const { editor, text } = realEditor();
		const props = swapProps();
		render(createElement(LiveDiff, { articlePath: "cat/a.md", editor, updateDiffOptions: jest.fn(), ...props }));
		act(() => useLiveDiffStore.setState({ session: revisionSession(1) as never }));
		await waitFor(() => expect(text()).toBe("ЗаголовокРевизия"));

		const other = { type: "doc", content: [paragraph("Заголовок"), paragraph("Другая ревизия")] };
		act(() => useLiveDiffStore.setState({ session: revisionSession(2, other) as never }));
		await waitFor(() => expect(text()).toBe("ЗаголовокДругая ревизия"));
		expect(props.flushUpdate).toHaveBeenCalledTimes(1);

		act(() => useLiveDiffStore.setState({ session: null }));
		await waitFor(() => expect(text()).toBe("ЗаголовокРабочая копия"));
	});

	it("gives the rights back and closes the session when the pending save fails", async () => {
		const { editor, text } = realEditor();
		const props = {
			flushUpdate: jest.fn(async () => Promise.reject(new Error("offline"))),
			setForeignContent: jest.fn(),
		};
		render(createElement(LiveDiff, { articlePath: "cat/a.md", editor, updateDiffOptions: jest.fn(), ...props }));
		act(() => useLiveDiffStore.setState({ session: revisionSession(1) as never }));
		await waitFor(() => expect(useLiveDiffStore.getState().session).toBeNull());
		expect(text()).toBe("ЗаголовокРабочая копия");
		expect(editor.isEditable).toBe(true);
		expect(props.setForeignContent).toHaveBeenLastCalledWith(false);
	});

	it("enables a HEAD comparison after a revision was cancelled while its save was in flight", async () => {
		const { editor } = realEditor();
		let finish: () => void = () => undefined;
		const updateDiffOptions = jest.fn();
		const props = {
			flushUpdate: jest.fn(
				() =>
					new Promise<void>((resolve) => {
						finish = resolve;
					}),
			),
			setForeignContent: jest.fn(),
		};
		render(createElement(LiveDiff, { articlePath: "cat/a.md", editor, updateDiffOptions, ...props }));
		act(() => useLiveDiffStore.setState({ session: revisionSession(1) as never }));
		await waitFor(() => expect(props.flushUpdate).toHaveBeenCalled());
		act(() => useLiveDiffStore.setState({ session: null }));
		await act(async () => finish());

		act(() => useLiveDiffStore.setState({ session: { ...session("on"), id: 7 } as never }));
		await waitFor(() => expect(updateDiffOptions).toHaveBeenCalledWith(expect.objectContaining({ enabled: true })));
	});

	it("re-saves from a recreated editor instead of restoring a state that belongs to the old one", async () => {
		const first = realEditor();
		const props = swapProps();
		const { rerender } = render(
			createElement(LiveDiff, {
				articlePath: "cat/a.md",
				editor: first.editor,
				updateDiffOptions: jest.fn(),
				...props,
			}),
		);
		act(() => useLiveDiffStore.setState({ session: revisionSession(1) as never }));
		await waitFor(() => expect(first.text()).toBe("ЗаголовокРевизия"));

		const second = realEditor();
		second.type(" (после отката)");
		rerender(
			createElement(LiveDiff, {
				articlePath: "cat/a.md",
				editor: second.editor,
				updateDiffOptions: jest.fn(),
				...props,
			}),
		);
		await waitFor(() => expect(second.text()).toBe("ЗаголовокРевизия"));
		expect(props.flushUpdate).toHaveBeenCalledTimes(2);

		act(() => useLiveDiffStore.setState({ session: null }));
		await waitFor(() => expect(second.text()).toBe("ЗаголовокРабочая копия (после отката)"));
	});

	it("shows the first commit read-only without switching the library on", async () => {
		const { editor, text } = realEditor();
		const updateDiffOptions = jest.fn();
		render(createElement(LiveDiff, { articlePath: "cat/a.md", editor, updateDiffOptions, ...swapProps() }));
		act(() => useLiveDiffStore.setState({ session: revisionSession(1, revisionTree, null) as never }));
		await waitFor(() => expect(text()).toBe("ЗаголовокРевизия"));
		expect(editor.isEditable).toBe(false);
		expect(updateDiffOptions).not.toHaveBeenCalledWith(expect.objectContaining({ enabled: true }));
	});
});
