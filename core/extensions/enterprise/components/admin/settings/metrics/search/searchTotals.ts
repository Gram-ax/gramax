import type { SearchChartDataPoint } from "../types";

export type SearchTotals = Omit<SearchChartDataPoint, "date">;

export const getSearchTotals = (data: SearchChartDataPoint[]): SearchTotals => {
	const totalSearches = data.reduce((acc, point) => acc + point.totalSearches, 0);
	if (!data.length || !totalSearches) {
		return {
			totalSearches: 0,
			avgCTR: 0,
			noClickRate: 0,
			refinementRate: 0,
		};
	}

	const weighBySearches = (rate: (point: SearchChartDataPoint) => number) =>
		Math.round(data.reduce((acc, point) => acc + rate(point) * point.totalSearches, 0) / totalSearches);

	return {
		totalSearches,
		avgCTR: weighBySearches((point) => point.avgCTR),
		noClickRate: weighBySearches((point) => point.noClickRate),
		// Refinement is a share of search sessions, not of searches, and a point has no session count to weigh by:
		// weighing it by searches would be wrong, so it stays a mean of the days.
		refinementRate: Math.round(data.reduce((acc, point) => acc + point.refinementRate, 0) / data.length),
	};
};
