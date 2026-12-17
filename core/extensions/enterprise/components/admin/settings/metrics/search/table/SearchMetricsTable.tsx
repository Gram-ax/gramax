import type { InitialTableData } from "@ext/enterprise/components/admin/settings/metrics/common/types";
import { UnifiedMetricsTable } from "@ext/enterprise/components/admin/settings/metrics/common/UnifiedMetricsTable";
import type { SearchSortByColumn, SortOrder } from "@ext/enterprise/components/admin/settings/metrics/filters";
import t from "@ext/localization/locale/translate";
import { memo, useMemo } from "react";
import {
	createSearchMetricsTableColumns,
	type SearchMetricsTableRow,
	type SearchTableDataResponse,
} from "./SearchMetricsTableConfig";

interface SearchMetricsTableProps {
	getSearchTableData: (
		cursor?: string,
		sortBy?: string,
		sortOrder?: string,
		limit?: number,
	) => Promise<SearchTableDataResponse | null>;
	initialData: InitialTableData<SearchMetricsTableRow>;
	sortBy: SearchSortByColumn;
	sortOrder: SortOrder;
	onSortChange: (tableKey: string) => (sortBy: string, sortOrder: SortOrder) => void;
	tableKey: string;
	onRowClick: (row: SearchMetricsTableRow) => void;
	selectedQuery: string | null;
	startDate: string;
	endDate: string;
	selectedCatalogs?: string[];
	selectedUserEmails?: string[];
	isLoading: boolean;
}

const getRowId = (row: SearchMetricsTableRow) => row.normalizedQuery;

const SearchMetricsTableInner = ({
	getSearchTableData,
	initialData,
	sortBy,
	sortOrder,
	onSortChange,
	tableKey,
	onRowClick,
	selectedQuery,
	startDate,
	endDate,
	selectedCatalogs,
	selectedUserEmails,
	isLoading,
}: SearchMetricsTableProps) => {
	const rowInteraction = useMemo(
		() => ({
			onRowClick,
			selectedRowId: selectedQuery,
		}),
		[onRowClick, selectedQuery],
	);

	const actualSortHandler = useMemo(() => onSortChange(tableKey), [onSortChange, tableKey]);

	const sorting = useMemo(
		() => ({
			sortBy,
			sortOrder,
			onSortChange: actualSortHandler,
			createSortableColumns: createSearchMetricsTableColumns,
		}),
		[sortBy, sortOrder, actualSortHandler],
	);
	return (
		<UnifiedMetricsTable
			dataLoader={getSearchTableData}
			dependencies={[
				startDate,
				endDate,
				sortBy,
				sortOrder,
				(selectedCatalogs ?? []).join(","),
				(selectedUserEmails ?? []).join(","),
			]}
			getRowId={getRowId}
			initialData={initialData}
			isLoading={isLoading}
			rowInteraction={rowInteraction}
			sorting={sorting}
			title={t("metrics.search.statistics-title")}
		/>
	);
};

const SearchMetricsTable = memo(SearchMetricsTableInner);

export default SearchMetricsTable;
