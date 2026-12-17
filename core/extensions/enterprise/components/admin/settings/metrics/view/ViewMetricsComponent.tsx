import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { useAdminHeader } from "@ext/enterprise/components/admin/hooks/useAdminHeader";
import { useHealthCheck } from "@ext/enterprise/components/admin/settings/HealthCheck";
import useMetricsFilters from "@ext/enterprise/components/admin/settings/metrics/filters";
import { ServiceUnavailableState } from "@ext/enterprise/components/admin/ui-kit/ServiceUnavailableState";
import { TabErrorBlock } from "@ext/enterprise/components/admin/ui-kit/TabErrorBlock";
import { Page } from "@ext/enterprise/types/Page";
import { getAdminPageTitle } from "@ext/enterprise/utils/getAdminPageTitle";
import t from "@ext/localization/locale/translate";
import { SettingsEmptyState } from "@ext/settings/components/shared";
import { useCallback, useState } from "react";
import MetricsChart from "../components/chart/MetricsChart";
import MetricsDateFilter from "../components/filters/MetricsDateFilter";
import MetricsExportActionsMenu from "../export/MetricsExportActionsMenu";
import type { ChartDataPoint } from "../types";
import { useVisitorsCount } from "./chart/useVisitorsCount";
import { viewMetricsChartConfig } from "./chart/viewMetricsConfig";
import ViewMetricsFilterDropdown from "./filters/ViewMetricsFilterDropdown";
import MetricsTable from "./table/MetricsTable";

const ViewMetricsComponent = () => {
	const {
		settings,
		ensureLoaded,
		getTabError,
		isInitialLoading,
		isRefreshing,
		getMetricsTableData,
		loadFilteredChartData,
		getMetricsUsers,
		getMetricsCatalogs,
		healthcheckDataProvider,
		exportViewHistory,
	} = useSettings();
	const metricsSettings = settings?.metrics;
	const { filters, setFilters } = useMetricsFilters("view");
	const { isHealthy, recheck } = useHealthCheck({
		healthcheckDataProvider,
	});
	const [chartData, setChartData] = useState<ChartDataPoint[] | null>(metricsSettings?.chartData);
	const [selectedArticleIds, setSelectedArticleIds] = useState<number[]>();
	const visitorsCount = useVisitorsCount({
		startDate: filters.startDate,
		endDate: filters.endDate,
		articleIds: selectedArticleIds,
		userEmails: filters.selectedUserEmails,
		anonymousFilter: filters.anonymousFilter,
		catalogFilter: filters.selectedCatalogs,
	});

	const tabError = getTabError("metrics");

	const handleFilterChange = useCallback(
		async (filterUpdate: Parameters<typeof setFilters>[0]) => {
			setFilters(filterUpdate);
			setChartData(null);
			setSelectedArticleIds(undefined);
			await ensureLoaded("metrics");
		},
		[setFilters, ensureLoaded],
	);

	const isContentUnavailable = Boolean(tabError) || isHealthy === false;
	const pending = isInitialLoading("metrics") || isHealthy === undefined;
	const filtersDisabled = pending || isRefreshing("metrics");

	useAdminHeader({
		title: <div className="flex gap-2">{getAdminPageTitle(Page.VIEW_METRICS)}</div>,
		actions: isContentUnavailable ? undefined : (
			<div className="flex justify-between gap-2">
				<ViewMetricsFilterDropdown
					anonymousFilter={filters.anonymousFilter}
					disabled={filtersDisabled}
					getMetricsCatalogs={getMetricsCatalogs}
					getMetricsUsers={getMetricsUsers}
					onAnonymousChange={(anonymousFilter) => handleFilterChange({ anonymousFilter })}
					onCatalogChange={(catalogs) => handleFilterChange({ selectedCatalogs: catalogs })}
					onUserChange={(emails) => handleFilterChange({ selectedUserEmails: emails })}
					selectedCatalogs={filters.selectedCatalogs ?? []}
					selectedUserEmails={filters.selectedUserEmails}
				/>
				<MetricsDateFilter
					dateRange={{
						startDate: filters.startDate,
						endDate: filters.endDate,
					}}
					disabled={filtersDisabled}
					interval={filters.interval}
					onChange={(newInterval, startDate, endDate) =>
						handleFilterChange({
							interval: newInterval,
							startDate,
							endDate,
						})
					}
				/>
				<MetricsExportActionsMenu
					disabled={filtersDisabled}
					fileName={`view-history-${filters.startDate}-${filters.endDate}`}
					onExport={(format, locale, signal) =>
						exportViewHistory(
							{
								format,
								startDate: filters.startDate,
								endDate: filters.endDate,
								userEmails: filters.selectedUserEmails,
								catalogs: filters.selectedCatalogs,
								anonymousFilter: filters.anonymousFilter,
								locale,
							},
							signal,
						)
					}
				/>
			</div>
		),
	});

	if (tabError) return <TabErrorBlock code={tabError} onRetry={() => ensureLoaded("metrics")} />;

	if (isHealthy === false)
		return (
			<ServiceUnavailableState
				onRetry={() => {
					recheck();
					void ensureLoaded("metrics");
				}}
				service="database"
			/>
		);

	const hasPeriodData = (metricsSettings?.chartData ?? []).length > 0;
	if (!pending && !hasPeriodData)
		return (
			<SettingsEmptyState
				description={t("settings-empty.metrics-no-data.description")}
				icon="chart-column"
				title={t("settings-empty.metrics-no-data.title")}
			/>
		);

	return (
		<div className="flex flex-1 flex-col gap-6">
			{!pending && (
				<MetricsChart
					axisLabelFormat={filters.axisLabelFormat}
					config={viewMetricsChartConfig}
					data={chartData ?? metricsSettings?.chartData ?? []}
					extraTotals={visitorsCount === null ? undefined : { visitors: visitorsCount.toLocaleString() }}
					onAxisLabelFormatChange={(format) => {
						setFilters({ axisLabelFormat: format });
					}}
					onVisibleFieldsChange={(updated) => {
						setFilters({ visibleMetrics: updated });
					}}
					title={t("metrics.viewChart.title")}
					visibleFields={filters.visibleMetrics}
				/>
			)}
			<div className="flex min-h-[400px] flex-[1_1_0px] flex-col">
				<MetricsTable
					catalogFilter={filters.selectedCatalogs}
					getMetricsTableData={(cursor, sortByParam, sortOrderParam) =>
						getMetricsTableData(
							cursor,
							filters.startDate,
							filters.endDate,
							sortByParam,
							sortOrderParam,
							filters.selectedUserEmails,
							filters.anonymousFilter,
							filters.selectedCatalogs,
						)
					}
					isLoading={pending}
					loadFilteredChartData={(articleIds) => {
						setSelectedArticleIds(articleIds);
						return loadFilteredChartData(
							filters.startDate,
							filters.endDate,
							articleIds,
							filters.selectedUserEmails,
							filters.anonymousFilter,
							filters.selectedCatalogs,
						);
					}}
					onFilteredChartDataChange={(data) => {
						setChartData(data);
						if (!data) setSelectedArticleIds(undefined);
					}}
					onSortChange={(sortBy, sortOrder) => setFilters({ sortBy, sortOrder })}
					sortBy={filters.sortBy}
					sortOrder={filters.sortOrder}
				/>
			</div>
		</div>
	);
};

export default ViewMetricsComponent;
