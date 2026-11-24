import tablePropsStore from "@ext/markdown/elements/table/edit/logic/tablePropsStore";
import type { FilterAndSortProps } from "@ext/markdown/elements/table/edit/model/tableTypes";
import { act, renderHook } from "@testing-library/react";

const propsWith = (marker: string) => ({ canSort: true, marker }) as unknown as FilterAndSortProps;

describe("tablePropsStore", () => {
	test("removeTableProps drops the entry and notifies readers of that position", () => {
		const owner = {};
		act(() => tablePropsStore.updateTableProps(101, propsWith("old"), owner));
		const { result, unmount } = renderHook(() => tablePropsStore.useFilterAndSortProps(101));
		expect(result.current).toMatchObject({ marker: "old" });

		act(() => tablePropsStore.removeTableProps(101, owner));

		expect(result.current).toBeUndefined();
		unmount();
	});

	test("a table that moved off a position leaves nothing for the next table read there", () => {
		const owner = {};
		act(() => {
			tablePropsStore.updateTableProps(202, propsWith("moved"), owner);
			tablePropsStore.removeTableProps(202, owner);
			tablePropsStore.updateTableProps(203, propsWith("moved"), owner);
		});

		const { result, unmount } = renderHook(() => tablePropsStore.useFilterAndSortProps(202));
		expect(result.current).toBeUndefined();
		unmount();
	});

	test("a table inserted above keeps its entry when the lower table moves off that position", () => {
		const lower = {};
		const inserted = {};
		act(() => {
			tablePropsStore.updateTableProps(303, propsWith("lower"), lower);
			// The inserted table renders first and writes the position the lower table still holds.
			tablePropsStore.updateTableProps(303, propsWith("inserted"), inserted);
			// Then the lower table moves: its cleanup drops its old position, its next run writes the new one.
			tablePropsStore.removeTableProps(303, lower);
			tablePropsStore.updateTableProps(310, propsWith("lower"), lower);
		});

		const { result, unmount } = renderHook(() => tablePropsStore.useFilterAndSortProps(303));
		expect(result.current).toMatchObject({ marker: "inserted" });
		unmount();
	});
});
