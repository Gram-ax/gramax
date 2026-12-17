import t from "@ext/localization/locale/translate";
import { isTextNode } from "@ext/markdown/core/render/logic/readContent";
import {
	getAggregatedValue,
	getFormattedValue,
	getFormatter,
	isAggregationMethod,
} from "@ext/markdown/elements/table/edit/logic/aggregation";
import type { AggregationMethod, AlignEnumTypes } from "@ext/markdown/elements/table/edit/model/tableTypes";
import type { JSONContent } from "@tiptap/core";

const getColumn = (rows: JSONContent[], columnID: number) => {
	const columnCells: JSONContent[] = [];

	for (const row of rows) {
		if (!row || isTextNode(row)) continue;

		let currentColumn = 0;

		for (const cell of row.content ?? []) {
			if (!cell || isTextNode(cell)) continue;

			const colspan = cell.attrs.colspan || 1;

			if (currentColumn <= columnID && columnID < currentColumn + colspan) {
				columnCells.push(cell);
				break;
			}

			currentColumn += colspan;
		}
	}

	return columnCells;
};

const createCell = (cell: JSONContent, content: JSONContent[]): JSONContent => {
	const attrs = { ...cell.attrs };
	delete attrs.aggregation;
	return { type: cell.type, attrs, content };
};

const paragraph = (text?: string): JSONContent => ({
	type: "paragraph",
	attrs: {},
	content: text === undefined ? [] : [{ type: "text", text }],
});

export const aggregateTable = (rows: JSONContent[]) => {
	const firstRow = rows[0];
	const firstRowChildren = firstRow.content ?? [];
	const columnsAggregation = firstRowChildren.map((cell) => cell.attrs.aggregation);

	if (!columnsAggregation.filter(Boolean).length) return;
	const aggregateCells: JSONContent[] = [];

	const formatter = getFormatter();
	columnsAggregation.forEach((type: AggregationMethod, index) => {
		const templateCell = firstRowChildren[index];

		if (!isAggregationMethod(type)) return aggregateCells.push(createCell(templateCell, [paragraph()]));

		const texts = getColumn(rows, index)
			.map((cell) => cell.content[0].content[0]?.text)
			.filter(Boolean);

		const aggregatedValue = getAggregatedValue(type, texts);
		const formattedValue = getFormattedValue(formatter, aggregatedValue);
		const cellChildren = [paragraph(`${t(`editor.table.aggregation.methods.${type}.name`)}: ${formattedValue}`)];

		aggregateCells.push(createCell(templateCell, cellChildren));
	});

	rows.push({ type: firstRow.type, attrs: {}, content: aggregateCells });
};

export const setCellAlignment = (rows: JSONContent[]) => {
	const columnsAlignment: string[] = (rows[0].content ?? []).map((cell) => cell.attrs.align);

	if (!columnsAlignment.filter(Boolean).length) return;

	columnsAlignment.forEach((type: AlignEnumTypes, index) => {
		if (!type) return;
		for (const cell of getColumn(rows, index)) cell.attrs.align = type;
	});
};
