import { readChildren } from "@ext/markdown/core/render/logic/readContent";
import { TableHeaderTypes } from "@ext/markdown/elements/table/edit/model/tableTypes";
import { parseCell } from "@ext/markdown/elements/table/pdf/tableCell";
import type { NodeOptions, pdfRenderContext } from "@ext/pdfExport/parseNodesPDF";
import type { JSONContent } from "@tiptap/core";
import type { TableRow } from "./types";

const isHeaderCell = (header: TableHeaderTypes, rowIndex: number, colIndex: number) =>
	((header === TableHeaderTypes.ROW || header === TableHeaderTypes.BOTH) && rowIndex === 0) ||
	((header === TableHeaderTypes.COLUMN || header === TableHeaderTypes.BOTH) && colIndex === 0);

export const parseRow = async (
	row: JSONContent,
	rowIndex: number,
	header: TableHeaderTypes,
	context: pdfRenderContext,
	options: NodeOptions,
): Promise<{ tableRow: TableRow; widths: (number | string)[] }> => {
	const tableRow: TableRow = [];
	const widths: (number | string)[] = [];
	let currentColIndex = 0;

	for (const cell of readChildren(row)) {
		const isHeader = isHeaderCell(header, rowIndex, currentColIndex);
		const { cellObject, colWidth } = await parseCell(cell, isHeader, tableRow, context, options);

		tableRow[currentColIndex] = cellObject;
		widths[currentColIndex] = colWidth;

		currentColIndex += cell.attrs.colspan || 1;
	}

	return { tableRow, widths };
};
