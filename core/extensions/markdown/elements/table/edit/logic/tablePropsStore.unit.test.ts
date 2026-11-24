import tablePropsStore from "@ext/markdown/elements/table/edit/logic/tablePropsStore";
import type { FilterAndSortProps } from "@ext/markdown/elements/table/edit/model/tableTypes";
import { act, renderHook } from "@testing-library/react";
import type { Editor } from "@tiptap/core";

const propsWith = (marker: string) => ({ canSort: true, marker }) as unknown as FilterAndSortProps;

describe("tablePropsStore", () => {
	const editor = {} as Editor;

	test("removeTableProps drops the entry and notifies readers of that position", () => {
		const owner = {};
		act(() => tablePropsStore.updateTableProps(editor, 101, propsWith("old"), owner));
		const { result, unmount } = renderHook(() => tablePropsStore.useFilterAndSortProps(editor, 101));
		expect(result.current).toMatchObject({ marker: "old" });

		act(() => tablePropsStore.removeTableProps(editor, 101, owner));

		expect(result.current).toBeUndefined();
		unmount();
	});

	test("a table that moved off a position leaves nothing for the next table read there", () => {
		const owner = {};
		act(() => {
			tablePropsStore.updateTableProps(editor, 202, propsWith("moved"), owner);
			tablePropsStore.removeTableProps(editor, 202, owner);
			tablePropsStore.updateTableProps(editor, 203, propsWith("moved"), owner);
		});

		const { result, unmount } = renderHook(() => tablePropsStore.useFilterAndSortProps(editor, 202));
		expect(result.current).toBeUndefined();
		unmount();
	});

	test("a table inserted above keeps its entry when the lower table moves off that position", () => {
		const lower = {};
		const inserted = {};
		act(() => {
			tablePropsStore.updateTableProps(editor, 303, propsWith("lower"), lower);
			// The inserted table renders first and writes the position the lower table still holds.
			tablePropsStore.updateTableProps(editor, 303, propsWith("inserted"), inserted);
			// Then the lower table moves: its cleanup drops its old position, its next run writes the new one.
			tablePropsStore.removeTableProps(editor, 303, lower);
			tablePropsStore.updateTableProps(editor, 310, propsWith("lower"), lower);
		});

		const { result, unmount } = renderHook(() => tablePropsStore.useFilterAndSortProps(editor, 303));
		expect(result.current).toMatchObject({ marker: "inserted" });
		unmount();
	});
});
