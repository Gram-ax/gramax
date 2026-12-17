import { getViewChartTotals } from "./viewMetricsConfig";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ext/settings/logic/cachedSettingsStore", () => ({ getCachedSetting: () => undefined }));

describe("history chart legend", () => {
	test("adds up visits and views, and gives no visitors total: the same person counts once per day", () => {
		const points = [
			{ date: "2026-10-01", views: 1500, visits: 10, visitors: 4 },
			{ date: "2026-10-02", views: 500, visits: 20, visitors: 4 },
		];

		expect(getViewChartTotals(points)).toEqual({ visits: "30", views: (2000).toLocaleString() });
	});
});
