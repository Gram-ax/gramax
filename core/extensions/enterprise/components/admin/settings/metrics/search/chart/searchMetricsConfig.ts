import t from "@ext/localization/locale/translate";
import { type AxisLabelFormat, aggregateByPeriod, formatDateForAxis } from "../../components/chart/chartUtils";
import type { ChartValueField, MetricsChartConfig } from "../../components/chart/configs/MetricsChartConfig.interface";
import type { SearchChartDataPoint } from "../../types";
import { getSearchTotals } from "../searchTotals";

export const SEARCH_FIELD_NAMES = ["totalSearches", "avgCTR", "noClickRate", "refinementRate"] as const;
export type SearchMetricField = (typeof SEARCH_FIELD_NAMES)[number];

export const SEARCH_CHART_COLORS: Record<SearchMetricField, string> = {
	avgCTR: "#34D399",
	refinementRate: "#A78BFA",
	noClickRate: "#FBBF24",
	totalSearches: "#60A5FA",
};

export const aggregateSearchData = (
	dataSet: SearchChartDataPoint[],
	format: AxisLabelFormat,
): SearchChartDataPoint[] => {
	if (format === "daily") return dataSet;

	const periodUnit = format === "weekly" ? "week" : "month";
	const countsMap = new Map<string, number>();

	const result = aggregateByPeriod(dataSet, periodUnit, (existing, point) => {
		const key = existing.date;
		const count = (countsMap.get(key) || 1) + 1;
		countsMap.set(key, count);

		// CTR and the no-click share are shares of searches: weighed by them, as the cards are, so the two still add
		// up to 100%. Refinement is a share of sessions, and a point has no session count to weigh it by.
		const searches = existing.totalSearches + point.totalSearches;
		const weighed = (a: number, b: number) =>
			searches ? (a * existing.totalSearches + b * point.totalSearches) / searches : 0;
		existing.avgCTR = weighed(existing.avgCTR, point.avgCTR);
		existing.noClickRate = weighed(existing.noClickRate, point.noClickRate);
		existing.totalSearches = searches;
		existing.refinementRate = (existing.refinementRate * (count - 1) + point.refinementRate) / count;
	});

	return result;
};

export const transformSearchData = (data: SearchChartDataPoint[], format: AxisLabelFormat) =>
	aggregateSearchData(data, format).map((point) => ({
		date: formatDateForAxis(point.date, format),
		totalSearches: point.totalSearches,
		avgCTR: point.avgCTR,
		noClickRate: point.noClickRate,
		refinementRate: point.refinementRate,
	}));

const getFields = (): ChartValueField<SearchMetricField>[] => [
	{
		name: "totalSearches",
		format: "integer",
		title: t("metrics.chart.totalSearches"),
	},
	{
		name: "avgCTR",
		format: "percent",
		title: t("metrics.chart.avgCTR"),
		hint: t("metrics.table.tooltips.ctr-percent"),
	},
	{
		name: "noClickRate",
		format: "percent",
		title: t("metrics.chart.noClickRate"),
		hint: t("metrics.table.tooltips.no-click-rate"),
	},
	{
		name: "refinementRate",
		format: "percent",
		title: t("metrics.chart.refinementRate"),
		hint: t("metrics.table.tooltips.refinement-rate-percent"),
	},
];

export const getSearchChartTotals = (data: SearchChartDataPoint[]): Record<SearchMetricField, string> => {
	const totals = getSearchTotals(data);
	return {
		totalSearches: totals.totalSearches.toLocaleString(),
		avgCTR: `${totals.avgCTR}%`,
		noClickRate: `${totals.noClickRate}%`,
		refinementRate: `${totals.refinementRate}%`,
	};
};

export const searchChartConfig: MetricsChartConfig<SearchMetricField, SearchChartDataPoint> = {
	get fields() {
		return getFields();
	},
	colors: SEARCH_CHART_COLORS,
	transformData: transformSearchData,
	getTotals: getSearchChartTotals,
};
