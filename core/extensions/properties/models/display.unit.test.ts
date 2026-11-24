import { Display, getPrintDisplay } from "@ext/properties/models/display";

describe("print view display", () => {
	test("prints a table as the article list", () => {
		expect(getPrintDisplay(Display.Table)).toBe(Display.List);
	});

	test("keeps the Gantt chart on paper", () => {
		expect(getPrintDisplay(Display.Gantt)).toBe(Display.Gantt);
	});
});
