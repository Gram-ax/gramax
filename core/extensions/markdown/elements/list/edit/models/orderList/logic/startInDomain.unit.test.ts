import startInDomain, { MAX_LIST_START } from "./startInDomain";

describe("Ordered list start number domain", () => {
	test("integer inside the domain is kept", () => {
		expect(startInDomain(0)).toBe(0);
		expect(startInDomain(7)).toBe(7);
		expect(startInDomain(MAX_LIST_START)).toBe(MAX_LIST_START);
	});

	test("integer outside the domain is clamped to its nearest bound", () => {
		expect(startInDomain(-1)).toBe(0);
		expect(startInDomain(MAX_LIST_START + 1)).toBe(MAX_LIST_START);
	});

	test("string of digits is read as a number", () => {
		expect(startInDomain("7")).toBe(7);
		expect(startInDomain(" 12 ")).toBe(12);
		expect(startInDomain("-3")).toBe(0);
	});

	test("string of digits past the float range is clamped to its bound, not dropped", () => {
		expect(startInDomain("9".repeat(400))).toBe(MAX_LIST_START);
		expect(startInDomain(`-${"9".repeat(400)}`)).toBe(0);
	});

	test("anything that is not a number or a string of digits means no number", () => {
		expect(startInDomain(null)).toBe(1);
		expect(startInDomain(undefined)).toBe(1);
		expect(startInDomain(Number.NaN)).toBe(1);
		expect(startInDomain(Number.POSITIVE_INFINITY)).toBe(1);
		expect(startInDomain(1.5)).toBe(1);
		expect(startInDomain("abc")).toBe(1);
		expect(startInDomain("")).toBe(1);
		expect(startInDomain(false)).toBe(1);
		expect(startInDomain([])).toBe(1);
		expect(startInDomain({})).toBe(1);
		expect(startInDomain({ toString: null })).toBe(1);
	});
});
