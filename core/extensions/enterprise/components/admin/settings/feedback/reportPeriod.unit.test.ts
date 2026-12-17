import { periodOfDays } from "./reportPeriod";

// Jest hands each test file its own `process.env`, so setting TZ here does not reach Date: the expectations are built
// from the machine's own midnight, which is what an administrator's browser uses.
const localMidnight = (year: number, month: number, day: number) => new Date(year, month - 1, day).toISOString();

describe("period of a report", () => {
	test("starts the day at the administrator's own midnight, not at UTC midnight", () => {
		expect(periodOfDays("2026-10-26", "2026-10-27")).toEqual({
			from: localMidnight(2026, 10, 26),
			to: localMidnight(2026, 10, 27),
		});
	});

	test("puts a comment of half past midnight of the 26th, local time, inside the day of the 26th", () => {
		const comment = new Date(2026, 9, 26, 0, 30).getTime();
		const { from, to } = periodOfDays("2026-10-26", "2026-10-27");

		expect(comment >= Date.parse(from) && comment < Date.parse(to)).toBe(true);
	});

	test("ends before the end day of the date filter, which it excludes", () => {
		expect(periodOfDays("2026-10-01", "2026-11-01").to).toBe(localMidnight(2026, 11, 1));
	});
});
