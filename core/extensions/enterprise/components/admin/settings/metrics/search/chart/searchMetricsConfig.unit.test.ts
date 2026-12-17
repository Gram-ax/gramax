import {
	aggregateSearchData,
	getSearchChartTotals,
	searchChartConfig,
	transformSearchData,
} from "./searchMetricsConfig";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ext/settings/logic/cachedSettingsStore", () => ({ getCachedSetting: () => undefined }));

const day = (date: string, totalSearches: number, avgCTR: number, refinementRate = 0) => ({
	date,
	totalSearches,
	avgCTR,
	noClickRate: 100 - avgCTR,
	refinementRate,
});

describe("aggregateSearchData", () => {
	// 10 searches at 50% and 30 at 10% are 8 clicked searches of 40: 20%, not the 30% of a plain mean of the days.
	it("weighs CTR and the no-click share of a week by the searches, as the cards do", () => {
		const [week] = aggregateSearchData([day("2026-10-12", 10, 50), day("2026-10-13", 30, 10)], "weekly");

		expect(week.totalSearches).toBe(40);
		expect(week.avgCTR).toBeCloseTo(20);
		expect(week.noClickRate).toBeCloseTo(80);
		expect(week.avgCTR + week.noClickRate).toBeCloseTo(100);
	});

	it("keeps the refinement share a mean of the days, having no session counts to weigh by", () => {
		const [week] = aggregateSearchData([day("2026-10-12", 10, 50, 20), day("2026-10-13", 30, 10, 40)], "weekly");

		expect(week.refinementRate).toBeCloseTo(30);
	});

	it("leaves the daily points as they are", () => {
		const data = [day("2026-10-12", 10, 50)];

		expect(aggregateSearchData(data, "daily")).toBe(data);
	});
});

describe("search chart points", () => {
	test("keep shares in percents, for the 0–100% axis", () => {
		const [point] = transformSearchData([day("2026-10-12", 10, 45, 20)], "daily");

		expect(point).toMatchObject({ totalSearches: 10, avgCTR: 45, noClickRate: 55, refinementRate: 20 });
	});

	test("a week is one point with the aggregated values", () => {
		const points = transformSearchData([day("2026-10-12", 10, 50), day("2026-10-13", 30, 10)], "weekly");

		expect(points).toHaveLength(1);
		expect(points[0]).toMatchObject({ totalSearches: 40 });
		expect(points[0].avgCTR).toBeCloseTo(20);
	});

	test("every field but the count is a share, so it goes on the right axis", () => {
		const formats = searchChartConfig.fields.map(({ name, format }) => [name, format]);

		expect(formats).toEqual([
			["totalSearches", "integer"],
			["avgCTR", "percent"],
			["noClickRate", "percent"],
			["refinementRate", "percent"],
		]);
	});
});

describe("search chart legend", () => {
	test("shows what each line came to over the period", () => {
		const points = [
			{ date: "2026-10-01", totalSearches: 1500, avgCTR: 80, noClickRate: 20, refinementRate: 10 },
			{ date: "2026-10-02", totalSearches: 500, avgCTR: 40, noClickRate: 60, refinementRate: 30 },
		];

		expect(getSearchChartTotals(points)).toEqual({
			totalSearches: (2000).toLocaleString(),
			avgCTR: "70%",
			noClickRate: "30%",
			refinementRate: "20%",
		});
	});

	test("every line has a total and a share explains itself", () => {
		const totals = getSearchChartTotals([]);
		for (const field of searchChartConfig.fields) {
			expect(totals[field.name]).toBeDefined();
			if (field.format === "percent") expect(field.hint).toBeTruthy();
		}
	});
});
