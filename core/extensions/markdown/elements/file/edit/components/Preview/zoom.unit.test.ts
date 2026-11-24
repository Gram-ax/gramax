import { getNextZoom } from "./zoom";

describe("file preview zoom", () => {
	it("moves to adjacent levels around 100%", () => {
		expect(getNextZoom(1, -1)).toBe(0.9);
		expect(getNextZoom(1, 1)).toBe(1.1);
	});

	it("stops at the minimum and maximum levels", () => {
		expect(getNextZoom(0.25, -1)).toBe(0.25);
		expect(getNextZoom(5, 1)).toBe(5);
	});
});
