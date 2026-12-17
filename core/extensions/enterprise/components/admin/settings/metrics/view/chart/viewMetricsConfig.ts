import t from "@ext/localization/locale/translate";
import { type AxisLabelFormat, aggregateByPeriod, formatDateForAxis } from "../../components/chart/chartUtils";
import type { ChartValueField, MetricsChartConfig } from "../../components/chart/configs/MetricsChartConfig.interface";
import type { ChartDataPoint } from "../../types";

export const VIEW_FIELD_NAMES = ["visitors", "visits", "views"] as const;
export type ViewMetricField = (typeof VIEW_FIELD_NAMES)[number];

export const VIEW_CHART_COLORS: Record<ViewMetricField, string> = {
	views: "#60A5FA",
	visits: "#A78BFA",
	visitors: "#34D399",
};

const aggregateViewData = (dataSet: ChartDataPoint[], format: AxisLabelFormat): ChartDataPoint[] => {
	if (format === "daily") return dataSet;

	const periodUnit = format === "weekly" ? "week" : "month";
	return aggregateByPeriod(dataSet, periodUnit, (existing, point) => {
		existing.views += point.views;
		existing.visits += point.visits;
		existing.visitors += point.visitors;
	});
};

const transformViewData = (data: ChartDataPoint[], format: AxisLabelFormat) =>
	aggregateViewData(data, format).map((point) => ({
		date: formatDateForAxis(point.date, format),
		views: point.views,
		visits: point.visits,
		visitors: point.visitors,
	}));

const fields: ChartValueField<ViewMetricField>[] = [
	{
		name: "visitors",
		format: "integer",
		title: t("metrics.chart.visitors"),
		hint: t("metrics.table.tooltips.visitors"),
	},
	{
		name: "visits",
		format: "integer",
		title: t("metrics.chart.visits"),
		hint: t("metrics.table.tooltips.visits"),
	},
	{
		name: "views",
		format: "integer",
		title: t("metrics.chart.views"),
		hint: t("metrics.table.tooltips.views"),
	},
];

/** Visitors are unique within a day, so their days do not add up to the period. */
export const getViewChartTotals = (data: ChartDataPoint[]): Partial<Record<ViewMetricField, string>> => ({
	visits: data.reduce((sum, point) => sum + point.visits, 0).toLocaleString(),
	views: data.reduce((sum, point) => sum + point.views, 0).toLocaleString(),
});

export const viewMetricsChartConfig: MetricsChartConfig<ViewMetricField, ChartDataPoint> = {
	fields,
	colors: VIEW_CHART_COLORS,
	transformData: transformViewData,
	getPointTotal: (point) => point.views + point.visits + point.visitors,
	getTotals: getViewChartTotals,
};
