import useNodeViewPosition from "@ext/markdown/elements/table/edit/logic/useNodeViewPosition";
import { act, renderHook } from "@testing-library/react";
import type { Editor } from "@tiptap/core";

const fakeEditor = () => {
	const handlers = new Set<() => void>();
	const editor = {
		on: jest.fn((_event: string, fn: () => void) => handlers.add(fn)),
		off: jest.fn((_event: string, fn: () => void) => handlers.delete(fn)),
	};
	const fireUpdate = () => act(() => handlers.forEach((fn) => fn()));
	return { editor: editor as unknown as Editor, raw: editor, handlers, fireUpdate };
};

describe("useNodeViewPosition", () => {
	test("re-renders with the new position on editor update when enabled", () => {
		const { editor, raw, handlers, fireUpdate } = fakeEditor();
		let pos = 10;
		const getPos = () => pos;
		const { result, unmount } = renderHook(() => useNodeViewPosition(editor, getPos));

		expect(raw.on).toHaveBeenCalledWith("update", expect.any(Function));
		pos = 15;
		fireUpdate();
		expect(result.current).toBe(15);

		unmount();
		expect(handlers.size).toBe(0);
	});

	test("does not subscribe to editor updates when disabled", () => {
		const { editor, raw } = fakeEditor();
		const getPos = () => 10;
		let renders = 0;
		const { result } = renderHook(() => {
			renders++;
			return useNodeViewPosition(editor, getPos, false);
		});

		expect(result.current).toBe(10);
		expect(raw.on).not.toHaveBeenCalled();
		expect(renders).toBe(1);
	});

	test("drops the subscription when it becomes disabled", () => {
		const { editor, handlers } = fakeEditor();
		const getPos = () => 10;
		const { rerender } = renderHook(({ enabled }) => useNodeViewPosition(editor, getPos, enabled), {
			initialProps: { enabled: true },
		});

		expect(handlers.size).toBe(1);
		rerender({ enabled: false });
		expect(handlers.size).toBe(0);
	});

	test("does not re-render a node view that the update removed", () => {
		const { editor, fireUpdate } = fakeEditor();
		let pos: number | undefined = 10;
		let renders = 0;
		renderHook(() => {
			renders++;
			return useNodeViewPosition(editor, () => pos);
		});

		pos = undefined;
		fireUpdate();
		expect(renders).toBe(1);
	});
});
