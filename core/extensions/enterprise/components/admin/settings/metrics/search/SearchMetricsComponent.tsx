import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { useAdminHeader } from "@ext/enterprise/components/admin/hooks/useAdminHeader";
import { useHealthCheck } from "@ext/enterprise/components/admin/settings/HealthCheck";
import SearchQueryDetailsTable from "@ext/enterprise/components/admin/settings/metrics/search/details/SearchQueryDetailsTable";
import ArticleRatingsTable from "@ext/enterprise/components/admin/settings/metrics/search/ratings/ArticleRatingsTable";
import { ServiceUnavailableState } from "@ext/enterprise/components/admin/ui-kit/ServiceUnavailableState";
import { TabErrorBlock } from "@ext/enterprise/components/admin/ui-kit/TabErrorBlock";
import { Page } from "@ext/enterprise/types/Page";
import { getAdminPageTitle } from "@ext/enterprise/utils/getAdminPageTitle";
import t from "@ext/localization/locale/translate";
import { SettingsEmptyState } from "@ext/settings/components/shared";
import { useCallback, useMemo, useRef, useState } from "react";
import MetricsChart from "../components/chart/MetricsChart";
import MetricsDateFilter from "../components/filters/MetricsDateFilter";
import MetricsExportActionsMenu from "../export/MetricsExportActionsMenu";
import type { SortOrder } from "../filters";
import useMetricsFilters from "../filters";
import { searchChartConfig } from "./chart/searchMetricsConfig";
import SearchMetricsFilterDropdown from "./filters/SearchMetricsFilterDropdown";
import SearchMetricsTable from "./table/SearchMetricsTable";
import type { SearchMetricsTableRow } from "./table/SearchMetricsTableConfig";

const TABLES_HEIGHT = 420;

const SearchMetricsComponent = () => {
	const {
		settings,
		ensureLoaded,
		getSearchTableData,
		getTabError,
		isInitialLoading,
		healthcheckDataProvider,
		isRefreshing,
		getSearchMetricsCatalogs,
		getMetricsUsers,
		exportSearchStatistics,
	} = useSettings();
	const { filters, setFilters } = useMetricsFilters("search");
	const { isHealthy, recheck } = useHealthCheck({
		healthcheckDataProvider,
	});
	const searchMetricsSettings = settings?.searchMetrics;

	const [userSelectedQuery, setUserSelectedQuery] = useState<string | null>(null);
	const selectedQuery = userSelectedQuery ?? searchMetricsSettings?.tableData?.[0]?.normalizedQuery ?? null;

	const queryDetailsRef = useRef<HTMLDivElement>(null);
	const getSearchTableDataRef = useRef(getSearchTableData);
	getSearchTableDataRef.current = getSearchTableData;

	const stableGetSearchTableData = useCallback(
		(cursor?: string, sortBy?: string, sortOrder?: string) =>
			getSearchTableDataRef.current(cursor, sortBy, sortOrder),
		[],
	);

	const tabError = getTabError("metrics");

	const handleTableRowClick = useCallback((row: SearchMetricsTableRow) => {
		setUserSelectedQuery(row.normalizedQuery);
	}, []);

	const createTableSortHandler: (
		tableKey: "queriesTable" | "queriesDetailsTable" | "articleRatingTable",
	) => (sortBy: string, sortOrder: SortOrder) => void = useCallback(
		(tableKey: "queriesTable" | "queriesDetailsTable" | "articleRatingTable") => {
			return (newSortBy: string, newSortOrder: SortOrder) => {
				setFilters({ [tableKey]: { ...filters[tableKey], sortBy: newSortBy, sortOrder: newSortOrder } });
			};
		},
		[setFilters, filters],
	);

	const initialData = useMemo(
		() => ({
			rows: searchMetricsSettings?.tableData ?? [],
			cursor: searchMetricsSettings?.nextTableCursor ?? null,
			hasMore: searchMetricsSettings?.hasMoreTableData ?? true,
		}),
		[
			searchMetricsSettings?.tableData,
			searchMetricsSettings?.nextTableCursor,
			searchMetricsSettings?.hasMoreTableData,
		],
	);

	const handleFilterChange = useCallback(
		async (filterUpdate: Parameters<typeof setFilters>[0]) => {
			setFilters(filterUpdate);
			await ensureLoaded("searchMetrics");
		},
		[setFilters, ensureLoaded],
	);

	const isContentUnavailable = Boolean(tabError) || isHealthy === false;
	const pending = isInitialLoading("metrics") || isHealthy === undefined;
	const filtersDisabled = pending || isRefreshing("metrics");

	useAdminHeader({
		title: <div className="flex gap-2">{getAdminPageTitle(Page.SEARCH_METRICS)}</div>,
		actions: isContentUnavailable ? undefined : (
			<div className="flex items-center gap-2">
				<SearchMetricsFilterDropdown
					disabled={filtersDisabled}
					getMetricsCatalogs={getSearchMetricsCatalogs}
					getMetricsUsers={getMetricsUsers}
					onCatalogChange={(catalogs) => handleFilterChange({ selectedCatalogs: catalogs })}
					onUserChange={(emails) => handleFilterChange({ selectedUserEmails: emails })}
					selectedCatalogs={filters.selectedCatalogs ?? []}
					selectedUserEmails={filters.selectedUserEmails ?? []}
				/>
				<MetricsDateFilter
					dateRange={{
						startDate: filters.startDate,
						endDate: filters.endDate,
					}}
					disabled={filtersDisabled}
					interval={filters.interval}
					onChange={(newInterval, startDate, endDate) =>
						handleFilterChange({ interval: newInterval, startDate, endDate })
					}
				/>
				<MetricsExportActionsMenu
					disabled={filtersDisabled}
					fileName={`search-statistics-${filters.startDate}-${filters.endDate}`}
					onExport={(format, locale, signal) =>
						exportSearchStatistics(
							{
								format,
								startDate: filters.startDate,
								endDate: filters.endDate,
								catalogs: filters.selectedCatalogs,
								userEmails: filters.selectedUserEmails ?? [],
								locale,
							},
							signal,
						)
					}
				/>
			</div>
		),
	});

	if (tabError) return <TabErrorBlock code={tabError} onRetry={() => ensureLoaded("searchMetrics")} />;

	if (isHealthy === false)
		return (
			<ServiceUnavailableState
				onRetry={() => {
					recheck();
					void ensureLoaded("searchMetrics");
				}}
				service="database"
			/>
		);

	const hasPeriodData = (searchMetricsSettings?.chartData ?? []).length > 0;
	if (!pending && !hasPeriodData)
		return (
			<SettingsEmptyState
				description={t("settings-empty.metrics-no-data.description")}
				icon="chart-column"
				title={t("settings-empty.metrics-no-data.title")}
			/>
		);

	return (
		<div className="flex flex-col gap-6">
			{!pending && (
				<MetricsChart
					axisLabelFormat={filters.chart.axisLabelFormat}
					config={searchChartConfig}
					data={searchMetricsSettings?.chartData ?? []}
					onAxisLabelFormatChange={(format) => {
						setFilters({ chart: { ...filters.chart, axisLabelFormat: format } });
					}}
					onVisibleFieldsChange={(updated) => {
						setFilters({ chart: { ...filters.chart, visibleMetrics: updated } });
					}}
					title={t("metrics.searchChart.title")}
					visibleFields={filters.chart.visibleMetrics}
				/>
			)}
			<div className="flex flex-col" style={{ maxHeight: TABLES_HEIGHT }}>
				<SearchMetricsTable
					endDate={filters.endDate}
					getSearchTableData={stableGetSearchTableData}
					initialData={initialData}
					isLoading={pending}
					onRowClick={handleTableRowClick}
					onSortChange={createTableSortHandler}
					selectedCatalogs={filters.selectedCatalogs}
					selectedQuery={selectedQuery}
					selectedUserEmails={filters.selectedUserEmails}
					sortBy={filters.queriesTable.sortBy}
					sortOrder={filters.queriesTable.sortOrder}
					startDate={filters.startDate}
					tableKey="queriesTable"
				/>
			</div>
			<div className="flex flex-col" style={{ maxHeight: TABLES_HEIGHT }}>
				<SearchQueryDetailsTable
					endDate={filters.endDate}
					isLoading={pending}
					onSortChange={createTableSortHandler}
					selectedQuery={selectedQuery}
					selectedUserEmails={filters.selectedUserEmails}
					sortBy={filters.queriesDetailsTable.sortBy}
					sortOrder={filters.queriesDetailsTable.sortOrder}
					startDate={filters.startDate}
					tableKey="queriesDetailsTable"
				/>
			</div>
			<div className="flex flex-col" ref={queryDetailsRef} style={{ maxHeight: TABLES_HEIGHT }}>
				<ArticleRatingsTable
					endDate={filters.endDate}
					isLoading={pending}
					onSortChange={createTableSortHandler}
					selectedCatalogs={filters.selectedCatalogs}
					selectedUserEmails={filters.selectedUserEmails}
					sortBy={filters.articleRatingTable.sortBy}
					sortOrder={filters.articleRatingTable.sortOrder}
					startDate={filters.startDate}
					tableKey="articleRatingTable"
				/>
			</div>
		</div>
	);
};

export default SearchMetricsComponent;
