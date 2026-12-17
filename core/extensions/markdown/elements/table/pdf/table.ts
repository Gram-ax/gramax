import { readChildren } from "@ext/markdown/core/render/logic/readContent";
import { parseTable } from "@ext/markdown/elements/table/pdf/utils/parseTable";
import { BASE_CONFIG, TABLE_STYLE } from "@ext/pdfExport/config";
import type { NodeOptions, pdfRenderContext } from "@ext/pdfExport/parseNodesPDF";
import type { JSONContent } from "@tiptap/core";
import type { ContentTable } from "pdfmake/interfaces";

export async function tableCase(
	table: JSONContent,
	context: pdfRenderContext,
	options: NodeOptions,
): Promise<ContentTable> {
	const rows: JSONContent[] = JSON.parse(JSON.stringify(readChildren(table)));
	const { body, widths } = await parseTable(rows, table.attrs.header, context, options);

	const maxColumns = Math.max(...body.map((row) => row.length));
	const normalizedBody = body.map((row) => {
		while (row.length < maxColumns) {
			row.push({
				text: " ",
				margin: [
					BASE_CONFIG.FONT_SIZE * 0.375,
					BASE_CONFIG.FONT_SIZE * 0.375,
					BASE_CONFIG.FONT_SIZE * 0.375,
					BASE_CONFIG.FONT_SIZE * 0.0625,
				],
			});
		}
		return row;
	});

	const normalizedWidths =
		widths.length < maxColumns ? [...widths, ...Array(maxColumns - widths.length).fill("auto")] : widths;

	return {
		table: {
			dontBreakRows: true,
			body: normalizedBody,
			widths: normalizedWidths,
		},
		layout: TABLE_STYLE,
	};
}
