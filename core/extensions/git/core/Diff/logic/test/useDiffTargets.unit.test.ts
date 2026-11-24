/** biome-ignore-all lint/style/useNamingConvention: __esModule is the jest default-export mock convention */
import { renderHook, waitFor } from "@testing-library/react";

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

import useDiff from "@ext/git/core/Diff/logic/hooks/useDiff";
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
		view: { dispatch },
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
