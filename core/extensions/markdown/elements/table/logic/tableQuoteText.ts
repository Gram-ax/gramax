import type { Node } from "@tiptap/pm/model";
import { type CellSelection, TableMap } from "prosemirror-tables";

const cellText = (cell: Node) => cell.textBetween(0, cell.content.size, " ").replace(/\s+/g, " ").trim();

const isCellStart = (map: TableMap, row: number, col: number) => {
	const index = row * map.width + col;
	const pos = map.map[index];
	return (col === 0 || map.map[index - 1] !== pos) && (row === 0 || map.map[index - map.width] !== pos);
};

export const tableToQuoteText = (table: Node): string => {
	const map = TableMap.get(table);
	return Array.from({ length: map.height }, (_, row) =>
		Array.from({ length: map.width }, (_, col) =>
			isCellStart(map, row, col) ? cellText(table.nodeAt(map.map[row * map.width + col])) : "",
		).join("\t"),
	).join("\n");
};

export const cellSelectionToQuoteText = (selection: CellSelection): string => {
	const content = selection.content().content;
	const table =
		content.firstChild.type.name === "table" ? content.firstChild : selection.$anchorCell.node(-1).copy(content);
	return tableToQuoteText(table);
};
