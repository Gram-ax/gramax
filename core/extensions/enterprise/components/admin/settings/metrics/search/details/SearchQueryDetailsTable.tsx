import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { UnifiedMetricsTable } from "@ext/enterprise/components/admin/settings/metrics/common/UnifiedMetricsTable";
import type { SortOrder } from "@ext/enterprise/components/admin/settings/metrics/filters";
import t from "@ext/localization/locale/translate";
import { memo, useCallback, useMemo } from "react";
import {
	createSearchQueryDetailsTableColumns,
	type SearchQueryDetailRow,
	type SearchQueryDetailSortByColumn,
} from "./SearchQueryDetailsTableConfig";

interface SearchQueryDetailsTableProps {
	selectedQuery: string | null;
	startDate: string;
	endDate: string;
	sortBy: SearchQueryDetailSortByColumn;
	sortOrder: SortOrder;
	onSortChange: (tableKey: string) => (sortBy: string, sortOrder: SortOrder) => void;
	tableKey: string;
	selectedUserEmails?: string[];
	isLoading: boolean;
}

const getRowId = (row: SearchQueryDetailRow, index: number) => `${row.articleUrl}-${index}`;

const emptyInitialData = {
	rows: [] as SearchQueryDetailRow[],
	cursor: null,
	hasMore: true,
};

const SearchQueryDetailsTableInner = ({
	selectedQuery,
	startDate,
	endDate,
	sortBy,
	sortOrder,
	onSortChange,
	tableKey,
	selectedUserEmails,
	isLoading,
}: SearchQueryDetailsTableProps) => {
	const { getSearchQueryDetails } = useSettings();

	const dataLoader = useCallback(
		async (cursor?: number, sortByParam?: string, sortOrderParam?: string, limit?: number) => {
			if (!selectedQuery) return null;

			return await getSearchQueryDetails(
				selectedQuery,
				startDate,
				endDate,
				cursor,
				sortByParam ?? sortBy,
				sortOrderParam ?? sortOrder,
				limit,
				selectedUserEmails?.length ? selectedUserEmails : undefined,
			);
		},
		[selectedQuery, startDate, endDate, getSearchQueryDetails, sortBy, sortOrder, selectedUserEmails],
	);

	const dependencies = useMemo(
		() => [selectedQuery, startDate, endDate, sortBy, sortOrder, (selectedUserEmails ?? []).join(",")],
		[selectedQuery, startDate, endDate, sortBy, sortOrder, selectedUserEmails],
	);

	const actualSortHandler = useMemo(() => onSortChange(tableKey), [onSortChange, tableKey]);

	const sorting = useMemo(
		() => ({
			sortBy,
			sortOrder,
			onSortChange: actualSortHandler,
			createSortableColumns: createSearchQueryDetailsTableColumns,
		}),
		[sortBy, sortOrder, actualSortHandler],
	);

	return (
		<UnifiedMetricsTable
			dataLoader={dataLoader}
			dependencies={dependencies}
			getRowId={getRowId}
			initialData={emptyInitialData}
			isLoading={isLoading}
			sorting={sorting}
			title={`${t("metrics.search.query-details-title")} (${selectedQuery ?? 0})`}
		/>
	);
};

const SearchQueryDetailsTable = memo(SearchQueryDetailsTableInner);

export default SearchQueryDetailsTable;
