/** @jest-environment node */
import { formatSize, isAllowedSize, MAX_WIDGET_H, snapSize } from "./widgetSizes";

describe("isAllowedSize", () => {
	test.each([
		[1, 1],
		[3, 2],
		[2, 6],
		[4, MAX_WIDGET_H],
	])("%i × %i half rows is allowed", (w, h) => expect(isAllowedSize(w, h)).toBe(true));

	test.each([
		[0, 2],
		[5, 2],
		[1, 0],
		[1, 3],
		[1, 5],
		[1, MAX_WIDGET_H + 2],
		[1.5, 2],
	])("%p × %p is not", (w, h) => expect(isAllowedSize(w, h)).toBe(false));
});

describe("snapSize", () => {
	test("rounds to whole columns and whole rows", () => {
		expect(snapSize(2.4, 3.2, 4)).toEqual([2, 4]);
	});

	test("half a row is the only step below a row", () => {
		expect(snapSize(1, 1.4, 4)).toEqual([1, 1]);
		expect(snapSize(1, 1.6, 4)).toEqual([1, 2]);
	});

	test("never wider than the grid, never lower than half a row", () => {
		expect(snapSize(3.8, 0.2, 2)).toEqual([2, 1]);
	});

	test("never taller than the limit", () => {
		expect(snapSize(1, MAX_WIDGET_H + 3, 4)).toEqual([1, MAX_WIDGET_H]);
	});
});

test("formatSize shows rows, not half rows", () => {
	expect(formatSize([2, 1])).toBe("2 × 0.5");
	expect(formatSize([2, 4])).toBe("2 × 2");
});
