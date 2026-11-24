import { releaseDate } from "./compileTimeEnv.mjs";

const october = { year: "2026", month: "10", lastDay: 31 };

describe("releaseDate", () => {
	test("inside the release month it is today", () => {
		expect(releaseDate(october, new Date(2026, 9, 21))).toBe("2026.10.21");
	});

	test("before the release month it is the first day", () => {
		expect(releaseDate(october, new Date(2026, 8, 28))).toBe("2026.10.1");
	});

	test("after the release month it is the last day", () => {
		expect(releaseDate(october, new Date(2026, 10, 3))).toBe("2026.10.31");
	});

	test("compares years, not only months", () => {
		expect(releaseDate(october, new Date(2025, 11, 15))).toBe("2026.10.1");
		expect(releaseDate(october, new Date(2027, 0, 15))).toBe("2026.10.31");
	});

	test("drops the leading zero of the month", () => {
		expect(releaseDate({ year: "2026", month: "09", lastDay: 30 }, new Date(2026, 8, 5))).toBe("2026.9.5");
	});
});
