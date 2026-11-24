import { canSortTable, getSaved } from "@ext/markdown/elements/table/render/logic/sortFilterUtilsRender";
import type { ReactNode } from "react";

// The props a reading-mode cell gets from the renderer.
const Cell = (props: { colspan?: number; filter?: string[]; sort?: string; children: ReactNode }) => (
	<td>{props.children}</td>
);

// A first row merged into one cell: the row element gets a single child, not an array.
const mergedHeaderRow = (
	<tr>
		<Cell colspan={2} filter={["x"]} sort="asc">
			a
		</Cell>
	</tr>
);

describe("Sort and filter of a table whose first row is one merged cell", () => {
	test("getSaved reads the single cell", () => {
		expect(getSaved(mergedHeaderRow)).toEqual({ filter: { 0: ["x"] }, sort: { 0: "asc" }, sortingOrder: [] });
	});

	test("canSortTable refuses a merged header", () => {
		expect(canSortTable({ headerRow: mergedHeaderRow, rowsArray: [] })).toBe(false);
	});
});
