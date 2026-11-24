import type { CellMerge } from "./cellMerges";

export type SheetGrid = { rows: unknown[][]; colCount: number; merges: CellMerge[] };

const hasValue = (cell: unknown) => cell !== undefined && cell !== null && cell !== "";

/**
 * A sheet's dimension (`!ref`) also covers styled cells without values, so it can stretch far past the data.
 * Cuts the empty rows and columns off the end of the grid. Blank rows and columns inside the data stay,
 * so merge coordinates still line up. A merge whose top-left cell holds a value keeps its full extent;
 * other merges are clamped to the remaining grid or dropped when nothing of them is left.
 */
export const trimEmptyTail = ({ rows, colCount, merges }: SheetGrid): SheetGrid => {
	let rowCount = 0;
	let usedCols = 0;

	rows.forEach((row, rowIndex) => {
		const lastCol = Math.min(row.length, colCount) - 1;
		for (let col = lastCol; col >= 0; col--) {
			if (!hasValue(row[col])) continue;
			rowCount = rowIndex + 1;
			usedCols = Math.max(usedCols, col + 1);
			break;
		}
	});

	for (const merge of merges) {
		if (!hasValue(rows[merge.row]?.[merge.col])) continue;
		rowCount = Math.max(rowCount, Math.min(merge.row + merge.rowSpan, rows.length));
		usedCols = Math.max(usedCols, Math.min(merge.col + merge.colSpan, colCount));
	}

	const trimmedMerges = merges
		.filter((merge) => merge.row < rowCount && merge.col < usedCols)
		.map((merge) => ({
			...merge,
			rowSpan: Math.min(merge.rowSpan, rowCount - merge.row),
			colSpan: Math.min(merge.colSpan, usedCols - merge.col),
		}));

	return {
		rows: rows.slice(0, rowCount).map((row) => (row.length > usedCols ? row.slice(0, usedCols) : row)),
		colCount: usedCols,
		merges: trimmedMerges,
	};
};
