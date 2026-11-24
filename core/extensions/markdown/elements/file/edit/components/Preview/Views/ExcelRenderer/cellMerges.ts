import type { CellAddress, Range } from "@e965/xlsx";

export type CellMerge = { row: number; col: number; rowSpan: number; colSpan: number };

export const getSheetMerges = (merges: Range[] | undefined, origin: CellAddress): CellMerge[] =>
	(merges ?? []).map(({ s, e }) => {
		const row = Math.max(s.r, origin.r);
		const col = Math.max(s.c, origin.c);
		return { row: row - origin.r, col: col - origin.c, rowSpan: e.r - row + 1, colSpan: e.c - col + 1 };
	});

export const groupMergesByRow = (merges: CellMerge[], rowCount: number): CellMerge[][] => {
	const byRow: CellMerge[][] = Array.from({ length: rowCount }, () => []);

	for (const merge of merges) {
		if (merge.row >= rowCount) continue;
		// a merge reaching past the last row would stretch into the spacer row under the table
		const clipped = { ...merge, rowSpan: Math.min(merge.rowSpan, rowCount - merge.row) };
		for (let row = clipped.row; row < clipped.row + clipped.rowSpan; row++) byRow[row].push(clipped);
	}

	return byRow;
};

/** Every row is rendered (the preview's table does not scroll on its own), so a merge is drawn whole in its top row. */
export const layoutRowCells = (rowIndex: number, colCount: number, mergesInRow: CellMerge[]): CellMerge[] => {
	const cells: CellMerge[] = [];

	for (let col = 0; col < colCount; ) {
		const merge = mergesInRow.find((m) => m.col <= col && col < m.col + m.colSpan);

		if (!merge) {
			cells.push({ row: rowIndex, col, rowSpan: 1, colSpan: 1 });
			col++;
			continue;
		}

		if (rowIndex === merge.row) cells.push(merge);
		col = merge.col + merge.colSpan;
	}

	return cells;
};
