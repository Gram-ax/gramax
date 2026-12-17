import type { AxisLabelFormat } from "@ext/enterprise/components/admin/settings/metrics/components/chart/chartUtils";
import type { MetricsChartConfig } from "@ext/enterprise/components/admin/settings/metrics/components/chart/configs/MetricsChartConfig.interface";
import { sectionTitleClass } from "@ext/enterprise/components/admin/ui-kit/SettingsSection";
import t from "@ext/localization/locale/translate";
import { SettingsEmptyState } from "@ext/settings/components/shared";
import { Divider } from "@ui-kit/Divider";
import { ToggleGroup, ToggleGroupItem } from "@ui-kit/ToggleGroup";
import { useMemo } from "react";
import MetricsChartLegend from "./MetricsChartLegend";
import MetricsChartPlot from "./MetricsChartPlot";

interface MetricsChartProps<TField extends string, TData> {
	data: TData[];
	config: MetricsChartConfig<TField, TData>;
	visibleFields: Record<TField, boolean>;
	onVisibleFieldsChange: (visibleFields: Record<TField, boolean>) => void;
	axisLabelFormat: AxisLabelFormat;
	onAxisLabelFormatChange: (format: AxisLabelFormat) => void;
	title: string;
	extraTotals?: Partial<Record<TField, string>>;
}

const MetricsChart = <TField extends string, TData>({
	data,
	config,
	visibleFields,
	onVisibleFieldsChange,
	axisLabelFormat,
	onAxisLabelFormatChange,
	title,
	extraTotals,
}: MetricsChartProps<TField, TData>) => {
	const points = useMemo(() => config.transformData(data, axisLabelFormat), [data, axisLabelFormat, config]);
	const activeFields = useMemo(
		() => config.fields.filter(({ name }) => visibleFields[name]),
		[config.fields, visibleFields],
	);

	const changeActiveFields = (fields: TField[]) => {
		const updated = Object.fromEntries(config.fields.map(({ name }) => [name, fields.includes(name)]));
		onVisibleFieldsChange(updated as Record<TField, boolean>);
	};

	if (data.length === 0) {
		return (
			<div className="flex items-center justify-center rounded-md border border-dashed py-6">
				<SettingsEmptyState
					className="min-h-0"
					description={t("settings-empty.metrics-no-data.description")}
					icon="chart-column"
					opticalCenter={false}
					size="sm"
					title={t("settings-empty.metrics-no-data.title")}
				/>
			</div>
		);
	}

	return (
		<div className="border rounded-lg p-4 w-full relative" style={{ borderColor: "hsl(var(--secondary-border))" }}>
			<div className="flex justify-between items-start mb-3">
				<div>
					<h6 className={sectionTitleClass}>{title}</h6>
					<p className="text-xs text-muted mt-0.5">
						{axisLabelFormat === "daily" && t("metrics.chart.daily-breakdown")}
						{axisLabelFormat === "weekly" && t("metrics.chart.weekly-breakdown")}
						{axisLabelFormat === "monthly" && t("metrics.chart.monthly-breakdown")}
					</p>
				</div>

				<ToggleGroup
					className="gap-0 rounded-lg border border-secondary-border shadow-soft-sm"
					onValueChange={(format: AxisLabelFormat | "") => format && onAxisLabelFormatChange(format)}
					type="single"
					value={axisLabelFormat}
					variant="default"
				>
					<ToggleGroupItem className="rounded-none rounded-l-md" value="daily">
						{t("metrics.chart.daily")}
					</ToggleGroupItem>
					<Divider className="h-9" orientation="vertical" />
					<ToggleGroupItem className="rounded-none" value="weekly">
						{t("metrics.chart.weekly")}
					</ToggleGroupItem>
					<Divider className="h-9" orientation="vertical" />
					<ToggleGroupItem className="rounded-none  rounded-r-md" value="monthly">
						{t("metrics.chart.monthly")}
					</ToggleGroupItem>
				</ToggleGroup>
			</div>

			<MetricsChartPlot
				colors={config.colors}
				fields={activeFields}
				getPointTotal={config.getPointTotal}
				points={points}
			/>

			<MetricsChartLegend
				activeFields={activeFields.map(({ name }) => name)}
				colors={config.colors}
				fields={config.fields}
				onActiveFieldsChange={changeActiveFields}
				totals={{ ...config.getTotals?.(data), ...extraTotals }}
			/>
		</div>
	);
};

export default MetricsChart;
