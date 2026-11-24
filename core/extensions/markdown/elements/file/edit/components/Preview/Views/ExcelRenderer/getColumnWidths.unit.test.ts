import * as XLSX from "@e965/xlsx";
import { DEFAULT_COLUMN_WIDTH, getColumnWidths } from "./getColumnWidths";

const readFirstSheet = (bookType: XLSX.BookType, ws: XLSX.WorkSheet) => {
	const wb = XLSX.utils.book_new();
	XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
	const buffer = XLSX.write(wb, { type: "array", bookType });
	return XLSX.read(new Uint8Array(buffer), { type: "array", cellStyles: true }).Sheets.Sheet1;
};

const widthsOf = (ws: XLSX.WorkSheet) => {
	const range = XLSX.utils.decode_range(ws["!ref"]);
	return getColumnWidths(ws["!cols"], range.s.c, range.e.c - range.s.c + 1);
};

describe("getColumnWidths", () => {
	it.each(["xlsx", "xls"] as const)("returns the widths stored in a %s file", (bookType) => {
		const ws = XLSX.utils.aoa_to_sheet([["Тариф", "Сумма", "Примечание"]]);
		ws["!cols"] = [{ wch: 10 }, { wch: 5 }, { wch: 60 }];

		const widths = widthsOf(readFirstSheet(bookType, ws));

		expect(widths).toHaveLength(3);
		expect(widths[0]).toBeGreaterThan(widths[1]);
		expect(widths[2]).toBeGreaterThan(5 * widths[0]);
	});

	it("gives columns without a stored width Excel's default width", () => {
		const ws = XLSX.utils.aoa_to_sheet([["a", "b", "c"]]);
		ws["!cols"] = [undefined, { wch: 30 }];

		const widths = widthsOf(readFirstSheet("xlsx", ws));

		expect(widths[0]).toBe(DEFAULT_COLUMN_WIDTH);
		expect(widths[1]).toBeGreaterThan(30);
		expect(widths[2]).toBe(DEFAULT_COLUMN_WIDTH);
	});

	it("aligns widths with the data when the sheet starts after column A", () => {
		const ws = XLSX.utils.aoa_to_sheet([[null, "b", "c"]]);
		ws["!ref"] = "B1:C1";
		ws["!cols"] = [{ wch: 2 }, { wch: 40 }, { wch: 20 }];

		const widths = widthsOf(readFirstSheet("xlsx", ws));

		expect(widths).toHaveLength(2);
		expect(widths[0]).toBeGreaterThan(widths[1]);
	});

	it("returns undefined when the file sets no column widths", () => {
		const ws = XLSX.utils.aoa_to_sheet([["a", "b"]]);

		expect(widthsOf(readFirstSheet("xlsx", ws))).toBeUndefined();
	});

	it("returns undefined when every column has the same width, as LibreOffice stores default columns", () => {
		const ws = XLSX.utils.aoa_to_sheet([["a", "b", "c"]]);
		ws["!cols"] = [{ wch: 11 }, { wch: 11 }, { wch: 11 }];

		expect(widthsOf(readFirstSheet("xlsx", ws))).toBeUndefined();
	});
});
