import { aggregateSearchData } from "./searchMetricsConfig";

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
