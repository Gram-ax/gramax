import * as XLSX from "@e965/xlsx";
import { getSheetMerges } from "./cellMerges";
import { trimEmptyTail } from "./trimEmptyTail";

const readFirstSheet = (ws: XLSX.WorkSheet) => {
	const wb = XLSX.utils.book_new();
	XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
	const buffer = XLSX.write(wb, { type: "array", bookType: "xlsx" });
	return XLSX.read(new Uint8Array(buffer), { type: "array", cellStyles: true }).Sheets.Sheet1;
};

const gridOf = (ws: XLSX.WorkSheet) => {
	const sheet = readFirstSheet(ws);
	const range = XLSX.utils.decode_range(sheet["!ref"]);
	return {
		rows: XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, rawNumbers: false, blankrows: true }),
		colCount: range.e.c - range.s.c + 1,
		merges: getSheetMerges(sheet["!merges"], range.s),
	};
};

describe("trimEmptyTail", () => {
	it("drops the empty rows and columns a dimension wider than the data adds", () => {
		const ws = XLSX.utils.aoa_to_sheet([
			["a", "b"],
			["c", "d"],
		]);
		ws["!ref"] = "A1:F500";

		const grid = trimEmptyTail(gridOf(ws));

		expect(grid.rows).toEqual([
			["a", "b"],
			["c", "d"],
		]);
		expect(grid.colCount).toBe(2);
	});

	it("keeps blank rows and columns inside the data so merges stay aligned", () => {
		const ws = XLSX.utils.aoa_to_sheet([["title"], [], ["x", undefined, "y"], []]);
		ws["!ref"] = "A1:D6";
		ws["!merges"] = [XLSX.utils.decode_range("A1:C1"), XLSX.utils.decode_range("A5:D6")];

		const grid = trimEmptyTail(gridOf(ws));

		expect(grid.rows).toHaveLength(3);
		expect(grid.rows[1]).toEqual([]);
		expect(grid.colCount).toBe(3);
		expect(grid.merges).toEqual([{ row: 0, col: 0, rowSpan: 1, colSpan: 3 }]);
	});

	it("keeps the full extent of a merge that holds a value and clamps an empty one to the data", () => {
		const grid = trimEmptyTail({
			rows: [["title", "", ""], ["a"], [], []],
			colCount: 5,
			merges: [
				{ row: 0, col: 0, rowSpan: 1, colSpan: 4 },
				{ row: 1, col: 1, rowSpan: 3, colSpan: 4 },
			],
		});

		expect(grid.rows).toEqual([["title", "", ""], ["a"]]);
		expect(grid.colCount).toBe(4);
		expect(grid.merges).toEqual([
			{ row: 0, col: 0, rowSpan: 1, colSpan: 4 },
			{ row: 1, col: 1, rowSpan: 1, colSpan: 3 },
		]);
	});

	it("returns an empty grid for a sheet without values", () => {
		expect(trimEmptyTail({ rows: [[], ["", undefined]], colCount: 3, merges: [] })).toEqual({
			rows: [],
			colCount: 0,
			merges: [],
		});
	});
});
