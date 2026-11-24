import { FIXED_COLUMN_ATTRIBUTE } from "@ext/markdown/elements/table/edit/components/Helpers/consts";
import { Children, cloneElement, type ReactElement, type ReactNode } from "react";

const span = (value: unknown) => Number(value ?? 1) || 1;

// A width is stated in the first row only, so every cell of the column is marked by where it sits.
const markFixedColumns = (rows: ReactNode[], fixed: boolean[]): ReactNode[] => {
	if (!fixed.some(Boolean)) return rows;

	const rowsTaken: number[] = [];

	return rows.map((row) => {
		if (!row || typeof row !== "object" || !("props" in row)) return row;

		let col = 0;
		const cells = Children.map((row as ReactElement).props.children, (cell) => {
			if (!cell || typeof cell !== "object" || !("props" in cell)) return cell;
			while (rowsTaken[col] > 0) col++;

			const colspan = span(cell.props.colspan);
			const rowspan = span(cell.props.rowspan);
			const spanned = fixed.slice(col, col + colspan);
			const isFixed = spanned.length === colspan && spanned.every(Boolean);
			for (let c = col; c < col + colspan; c++) rowsTaken[c] = rowspan;
			col += colspan;

			return isFixed ? cloneElement(cell, { [FIXED_COLUMN_ATTRIBUTE]: "" }) : cell;
		});

		for (let c = 0; c < rowsTaken.length; c++) if (rowsTaken[c] > 0) rowsTaken[c]--;

		return cloneElement(row as ReactElement, {}, cells);
	});
};

export default markFixedColumns;
