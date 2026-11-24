import { type CellMerge, getSheetMerges } from "./cellMerges";
import { getColumnWidths } from "./getColumnWidths";
import { trimEmptyTail } from "./trimEmptyTail";

export type ExcelParseRequest = {
	buffer: ArrayBuffer;
	sheetName?: string;
};

export type ExcelParseOkResponse = {
	ok: true;
	data: Record<string, unknown>[];
	sheetCount: number;
	sheetName: string;
	sheetNames: string[];
	firstCol: number;
	colCount: number;
	colWidths?: number[];
	merges: CellMerge[];
};

export type ExcelParseErrResponse = { ok: false; error: string };

export type ExcelParseResponse = ExcelParseOkResponse | ExcelParseErrResponse;

declare const self: Worker;

self.addEventListener("message", async (event: MessageEvent<ExcelParseRequest>) => {
	try {
		const xlsxLib = await import("@e965/xlsx");
		const workbook = xlsxLib.read(new Uint8Array(event.data.buffer), { type: "array", cellStyles: true });

		const sheetNames = workbook.SheetNames;
		const sheetName =
			event.data.sheetName && sheetNames.includes(event.data.sheetName) ? event.data.sheetName : sheetNames[0];
		const worksheet = workbook.Sheets[sheetName];

		const rawData = xlsxLib.utils.sheet_to_json<unknown[]>(worksheet, {
			header: 1,
			raw: false,
			rawNumbers: false,
			blankrows: true,
		});

		const range = worksheet["!ref"] ? xlsxLib.utils.decode_range(worksheet["!ref"]) : null;
		const { rows, colCount, merges } = trimEmptyTail({
			rows: rawData,
			colCount: range ? range.e.c - range.s.c + 1 : 0,
			merges: range ? getSheetMerges(worksheet["!merges"], range.s) : [],
		});

		const data = rows.map((row) =>
			row.reduce<Record<string, unknown>>((acc, cell, i) => {
				acc[String(i)] = cell ?? "";
				return acc;
			}, {}),
		);

		const response: ExcelParseResponse = {
			ok: true,
			data,
			sheetCount: sheetNames.length,
			sheetName,
			sheetNames,
			firstCol: range?.s.c ?? 0,
			colCount,
			colWidths: range ? getColumnWidths(worksheet["!cols"], range.s.c, colCount) : undefined,
			merges,
		};
		self.postMessage(response);
	} catch (e) {
		const response: ExcelParseResponse = { ok: false, error: String(e) };
		self.postMessage(response);
	}
});
