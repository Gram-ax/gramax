import { readGridMetrics } from "./gridMetrics";

afterEach(() => jest.restoreAllMocks());

test("reads columns, gap and row height off the grid, and the column width from its inner width", () => {
	const grid = document.createElement("div");
	Object.defineProperty(grid, "clientWidth", { value: 430 });
	jest.spyOn(window, "getComputedStyle").mockReturnValue({
		gridTemplateColumns: "100px 100px 100px 100px",
		columnGap: "10px",
		gridAutoRows: "45px",
	} as CSSStyleDeclaration);

	expect(readGridMetrics(grid)).toEqual({ cols: 4, gap: 10, colWidth: 100, rowHeight: 45 });
});
