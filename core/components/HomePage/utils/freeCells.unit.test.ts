/** @jest-environment node */
import { findFreeCells } from "./freeCells";

const S12 = { w: 1, h: 2 };
const S22 = { w: 2, h: 2 };
const LAYOUT = [S12, S12, S12, S22, S12];

describe("findFreeCells", () => {
	test("4 columns: one 1 × 2 place in column 4, rows 1–2", () => {
		expect(findFreeCells(LAYOUT, 4)).toEqual([{ col: 4, row: 1, w: 1, h: 2 }]);
	});

	test("2 columns: one 1 × 2 place in column 2, rows 3–4", () => {
		expect(findFreeCells(LAYOUT, 2)).toEqual([{ col: 2, row: 3, w: 1, h: 2 }]);
	});

	test("an empty tail after the last item is not a free cell", () => {
		expect(findFreeCells([S12, S12], 4)).toEqual([]);
	});

	test("a layout without holes has no free cells", () => {
		expect(findFreeCells([S12, S12, S12, S12], 4)).toEqual([]);
	});

	test("a card and a text strip that two columns turn into 2 × 2 leave column 2 empty", () => {
		expect(findFreeCells([S12, S22, S12], 2)).toEqual([{ col: 2, row: 1, w: 1, h: 2 }]);
	});
});
