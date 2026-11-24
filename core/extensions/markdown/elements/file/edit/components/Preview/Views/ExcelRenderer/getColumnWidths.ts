import type { ColInfo } from "@e965/xlsx";

// Excel's default column (8.43 characters plus cell padding), in ColInfo.width units
export const DEFAULT_COLUMN_WIDTH = 9.140625;

/**
 * Widths of the sheet's columns `firstCol..firstCol + count - 1` in ColInfo.width units (widths of the digit "0"),
 * or `undefined` when the file sets no column widths or gives every column the same one.
 */
export const getColumnWidths = (cols: ColInfo[] | undefined, firstCol: number, count: number): number[] | undefined => {
	if (!cols?.some((col) => col?.width)) return undefined;

	const widths = Array.from({ length: count }, (_, i) => cols[firstCol + i]?.width || DEFAULT_COLUMN_WIDTH);
	return widths.some((width) => width !== widths[0]) ? widths : undefined;
};
