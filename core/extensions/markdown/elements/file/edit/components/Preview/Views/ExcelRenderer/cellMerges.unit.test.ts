import * as XLSX from "@e965/xlsx";
import { getSheetMerges, groupMergesByRow, layoutRowCells } from "./cellMerges";

const readFirstSheet = (ws: XLSX.WorkSheet) => {
	const wb = XLSX.utils.book_new();
	XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
	const buffer = XLSX.write(wb, { type: "array", bookType: "xlsx" });
	return XLSX.read(new Uint8Array(buffer), { type: "array" }).Sheets.Sheet1;
};

describe("getSheetMerges", () => {
	it("returns merges relative to the sheet's first cell", () => {
		const ws = XLSX.utils.aoa_to_sheet([]);
		XLSX.utils.sheet_add_aoa(ws, [["title"], ["a", "b", "c"]], { origin: "B3" });
		ws["!ref"] = "B3:D5";
		ws["!merges"] = [XLSX.utils.decode_range("B3:D3"), XLSX.utils.decode_range("D4:D5")];

		const sheet = readFirstSheet(ws);
		const range = XLSX.utils.decode_range(sheet["!ref"]);

		expect(getSheetMerges(sheet["!merges"], range.s)).toEqual([
			{ row: 0, col: 0, rowSpan: 1, colSpan: 3 },
			{ row: 1, col: 2, rowSpan: 2, colSpan: 1 },
		]);
	});
});

describe("groupMergesByRow", () => {
	it("clips a merge reaching past the last row", () => {
		const byRow = groupMergesByRow([{ row: 2, col: 0, rowSpan: 5, colSpan: 1 }], 4);

		expect(byRow[3]).toEqual([{ row: 2, col: 0, rowSpan: 2, colSpan: 1 }]);
	});
});

describe("layoutRowCells", () => {
	const merges = [
		{ row: 0, col: 0, rowSpan: 1, colSpan: 3 },
		{ row: 1, col: 2, rowSpan: 3, colSpan: 1 },
	];
	const byRow = groupMergesByRow(merges, 5);

	it("renders a horizontal merge as one cell", () => {
		expect(layoutRowCells(0, 3, byRow[0])).toEqual([{ row: 0, col: 0, rowSpan: 1, colSpan: 3 }]);
	});

	it("draws a vertical merge whole in its top row and skips the cells it covers below", () => {
		expect(layoutRowCells(1, 3, byRow[1])).toEqual([
			{ row: 1, col: 0, rowSpan: 1, colSpan: 1 },
			{ row: 1, col: 1, rowSpan: 1, colSpan: 1 },
			{ row: 1, col: 2, rowSpan: 3, colSpan: 1 },
		]);
		expect(layoutRowCells(2, 3, byRow[2])).toEqual([
			{ row: 2, col: 0, rowSpan: 1, colSpan: 1 },
			{ row: 2, col: 1, rowSpan: 1, colSpan: 1 },
		]);
	});

	it("renders plain cells when the row has no merges", () => {
		expect(layoutRowCells(4, 2, byRow[4])).toEqual([
			{ row: 4, col: 0, rowSpan: 1, colSpan: 1 },
			{ row: 4, col: 1, rowSpan: 1, colSpan: 1 },
		]);
	});
});
