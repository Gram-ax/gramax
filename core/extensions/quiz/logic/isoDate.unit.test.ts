import {
	formatIsoDate,
	fromIsoDate,
	isIsoDate,
	isIsoDateRange,
	parseIsoDateRange,
	toIsoDate,
	toIsoDateRange,
} from "./isoDate";

const browserDate = (year: number, month: number, day: number) =>
	new Intl.DateTimeFormat(undefined, { day: "2-digit", month: "2-digit", year: "numeric" }).format(
		new Date(year, month, day),
	);

describe("isoDate", () => {
	test("round trip keeps the local day", () => {
		const local = new Date(2026, 9, 9, 23, 30);
		expect(toIsoDate(local)).toBe("2026-10-09");
		expect(fromIsoDate("2026-10-09").getDate()).toBe(9);
	});
	test("accepts only real calendar days in YYYY-MM-DD", () => {
		expect(isIsoDate("2026-10-09")).toBe(true);
		for (const value of ["2026-13-01", "2026-02-30", "2026-1-9", "09.10.2026", "", 20261009, null]) {
			expect(isIsoDate(value)).toBe(false);
		}
	});
	test("formats in the browser locale", () => {
		expect(formatIsoDate("2026-10-09")).toBe(browserDate(2026, 9, 9));
	});

	test("a period is two local days joined by a slash, start not after end", () => {
		expect(toIsoDateRange(new Date(2026, 9, 9), new Date(2026, 9, 15))).toBe("2026-10-09/2026-10-15");
		expect(isIsoDateRange("2026-10-09/2026-10-15")).toBe(true);
		expect(isIsoDateRange("2026-10-09/2026-10-09")).toBe(true);
		expect(isIsoDateRange("2026-10-15/2026-10-09")).toBe(false);
		expect(isIsoDateRange("2026-10-09")).toBe(false);
		expect(isIsoDateRange("2026-02-30/2026-03-01")).toBe(false);
		expect(parseIsoDateRange("2026-10-09/2026-10-15")?.to.getDate()).toBe(15);
	});
});
