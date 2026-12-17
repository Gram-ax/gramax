import type { AxisLabelFormat } from "../chartUtils";

export type ChartValueField<TField extends string> = {
	name: TField;
	format: "integer" | "percent";
	title: string;
	hint?: string;
};

export type ChartPoint<TField extends string> = { date: string } & Record<TField, number>;

export interface MetricsChartConfig<TField extends string, TData> {
	fields: ChartValueField<TField>[];
	colors: Record<TField, string>;
	transformData: (data: TData[], format: AxisLabelFormat) => ChartPoint<TField>[];
	/** What each line came to over the whole period. A line has none when its days do not add up, like visitors. */
	getTotals?: (data: TData[]) => Partial<Record<TField, string>>;
	/** The tooltip's «total» row for one date. */
	getPointTotal?: (point: ChartPoint<TField>) => number;
}
