import { digitsAfterDot, roundedOrderAfter } from "@core/FileStructue/Item/ItemOrderUtils";

describe("roundedOrderAfter", () => {
	test("after 1", () => expect(roundedOrderAfter([1, 2, 3], 1)).toBe(1.5));
	test("after 1.5", () => expect(roundedOrderAfter([1, 1.5, 2, 3], 1.5)).toBe(1.8));
	test("before 1.5", () => expect(roundedOrderAfter([1, 1.5], 1)).toBe(1.3));
	test("after 2", () => expect(roundedOrderAfter([1, 2, 3], 2)).toBe(2.5));
	test("after 0.5", () => expect(roundedOrderAfter([0.2, 0.5, 0.7], 0.5)).toBe(0.6));
	test("at the start, before 1", () => expect(roundedOrderAfter([1], 0)).toBe(0.5));
	test("at the start, before 0.5", () => expect(roundedOrderAfter([0.5, 1], 0)).toBe(0.3));
	test("at the start, before 0.1, never equal to it", () => expect(roundedOrderAfter([0.1, 1], 0)).toBe(0.06));
	test("at the start, before 0.01", () => expect(roundedOrderAfter([0.01, 1], 0)).toBe(0.006));
	test("at the end, after 2", () => expect(roundedOrderAfter([1, 2], 2)).toBe(3));
	test("at the end, after 2.5", () => expect(roundedOrderAfter([1, 2.5], 2.5)).toBe(3.5));
	test("between 0 and 0.25", () => expect(roundedOrderAfter([0, 0.25], 0)).toBe(0.14));

	test("between 2.98 and 3", () => expect(roundedOrderAfter([2.98, 3], 2.98)).toBe(2.99));
});

describe("digitsAfterDot", () => {
	test("0.001", () => expect(digitsAfterDot(0.001)).toBe(3));
	test("12344321.12", () => expect(digitsAfterDot(12344321.12)).toBe(2));
	test("15", () => expect(digitsAfterDot(15)).toBe(0));
});
