import { SortState, TableHeaderTypes } from "@ext/markdown/elements/table/edit/model/tableTypes";
import { useFilterAndSortRender } from "@ext/markdown/elements/table/render/components/FilterAndSort/useFilterAndSortRender";
import { act, renderHook } from "@testing-library/react";
import { createElement } from "react";

test("sorting another column replaces the previous sort in reading mode", () => {
	const headerRow = createElement("tr", {}, [
		createElement("td", { key: "name", sort: "asc" }, "Name"),
		createElement("td", { key: "status", filter: ["done"] }, "Status"),
	]);
	const rows = { headerRow, rowsArray: [] };
	const tableRef = { current: null };
	const setRows = jest.fn();
	const { result } = renderHook(() => useFilterAndSortRender(TableHeaderTypes.ROW, tableRef, rows, setRows, [0]));

	act(() => result.current.onSortChange(1, SortState.DESC));
	expect(result.current.active).toEqual({ filter: { 1: ["done"] }, sort: { 1: "desc" }, sortingOrder: [1] });

	act(() => result.current.onSortChange(1, SortState.ASC));
	expect(result.current.active.sortingOrder).toEqual([1]);

	act(() => result.current.onSortChange(1, null));
	expect(result.current.active.sort).toEqual({});
	expect(result.current.active.sortingOrder).toEqual([]);
});
