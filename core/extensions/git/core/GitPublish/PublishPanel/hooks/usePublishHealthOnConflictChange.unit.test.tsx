import { setEditorStore } from "@core-ui/stores/EditorStore";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import { act, renderHook } from "@testing-library/react";
import type { Editor } from "@tiptap/react";
import usePublishHealthOnConflictChange from "./usePublishHealthOnConflictChange";

jest.mock("@core-ui/timings", () => ({ timing: () => 0 }));

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const conflict = {
	type: "gitConflict",
	attrs: { raw: "conflict", resolution: null },
	content: [
		{
			type: "gitConflictMineSide",
			attrs: { author: null, date: null, kind: "mine", label: "HEAD", raw: "Mine" },
			content: [paragraph("Mine")],
		},
		{
			type: "gitConflictIncomingSide",
			attrs: { author: null, date: null, kind: "incoming", label: "main", raw: "Incoming" },
			content: [paragraph("Incoming")],
		},
	],
};

const createEditorStub = (initialContent: object[]) => {
	const schema = getSchema();
	const handlers = new Map<string, () => void>();
	const editor = {
		isDestroyed: false,
		on: jest.fn((event: string, handler: () => void) => handlers.set(event, handler)),
		off: jest.fn((event: string) => handlers.delete(event)),
		state: { doc: schema.nodeFromJSON({ content: initialContent, type: "doc" }) },
	} as unknown as Editor;

	return {
		editor,
		update(content: object[]) {
			(editor as unknown as { state: { doc: ReturnType<typeof schema.nodeFromJSON> } }).state.doc =
				schema.nodeFromJSON({ content, type: "doc" });
			handlers.get("update")?.();
		},
	};
};

describe("usePublishHealthOnConflictChange", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => {
		setEditorStore({ flushUpdate: null });
		jest.useRealTimers();
	});

	test("rechecks publish health when undo restores an unresolved conflict", async () => {
		const stub = createEditorStub([paragraph("Resolved")]);
		const recheck = jest.fn();
		renderHook(() => usePublishHealthOnConflictChange({ editor: stub.editor, isOpen: true, recheck }));

		await act(async () => {
			stub.update([conflict]);
			jest.runAllTimers();
			await Promise.resolve();
		});

		expect(recheck).toHaveBeenCalledTimes(1);
	});

	test("flushes the article before reading conflict state from the git manifest", async () => {
		const stub = createEditorStub([paragraph("Resolved")]);
		const order: string[] = [];
		setEditorStore({ flushUpdate: async () => void order.push("flush") });
		const recheck = jest.fn(() => void order.push("recheck"));
		renderHook(() => usePublishHealthOnConflictChange({ editor: stub.editor, isOpen: true, recheck }));

		await act(async () => {
			stub.update([conflict]);
			jest.runAllTimers();
			await Promise.resolve();
		});

		expect(order).toEqual(["flush", "recheck"]);
	});

	test("does not recheck for ordinary edits that keep the conflict state unchanged", () => {
		const stub = createEditorStub([paragraph("Before")]);
		const recheck = jest.fn();
		renderHook(() => usePublishHealthOnConflictChange({ editor: stub.editor, isOpen: true, recheck }));

		act(() => {
			stub.update([paragraph("After")]);
			jest.runAllTimers();
		});

		expect(recheck).not.toHaveBeenCalled();
	});
});
