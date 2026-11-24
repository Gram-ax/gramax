import { getSearchTotals } from "./searchTotals";

describe("getSearchTotals", () => {
	test("weighs each day's click rates by its searches", () => {
		const totals = getSearchTotals([
			{ date: "2026-10-14T00:00:00.000Z", totalSearches: 4, avgCTR: 50, noClickRate: 50, refinementRate: 0 },
			{ date: "2026-10-15T00:00:00.000Z", totalSearches: 2, avgCTR: 0, noClickRate: 100, refinementRate: 0 },
		]);

		expect(totals).toMatchObject({ totalSearches: 6, avgCTR: 33, noClickRate: 67 });
	});

	test("one day keeps its own rates", () => {
		const totals = getSearchTotals([
			{
				date: "2026-10-15T00:00:00.000Z",
				totalSearches: 6,
				avgCTR: 33.33,
				noClickRate: 66.67,
				refinementRate: 50,
			},
		]);

		expect(totals).toEqual({ totalSearches: 6, avgCTR: 33, noClickRate: 67, refinementRate: 50 });
	});

	test("no searches give zeros", () => {
		expect(getSearchTotals([])).toEqual({ totalSearches: 0, avgCTR: 0, noClickRate: 0, refinementRate: 0 });
	});
});
