import { sequentialMix } from "./heatScale";

describe("sequentialMix", () => {
	it("spreads the body cells from the lightest to the strongest tint", () => {
		expect(sequentialMix(10, 10, 50)).toBe(5);
		expect(sequentialMix(50, 10, 50)).toBe(55);
		expect(sequentialMix(30, 10, 50)).toBe(30);
	});

	it("makes a higher share darker", () => {
		expect(sequentialMix(0.31, 0.1, 0.5)).toBeGreaterThan(sequentialMix(0.24, 0.1, 0.5));
	});

	it("uses the lightest tint when every cell is equal", () => {
		expect(sequentialMix(7, 7, 7)).toBe(5);
	});

	it("clamps values outside the range", () => {
		expect(sequentialMix(100, 0, 10)).toBe(55);
		expect(sequentialMix(-5, 0, 10)).toBe(5);
	});
});
