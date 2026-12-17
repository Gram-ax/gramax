import { TableComponent } from "@ext/enterprise/components/admin/ui-kit/table/TableComponent";
import { TableToolbarTextInput } from "@ext/enterprise/components/admin/ui-kit/table/TableToolbarTextInput";
import {
	type UseSelectableTableArgs,
	useSelectableTable,
} from "@ext/enterprise/components/admin/ui-kit/table/useSelectableTable";
import t from "@ext/localization/locale/translate";
import type { ColumnDef, Row, RowSelectionState } from "@ui-kit/DataTable";
import { HorizontalScrollShadowContainer } from "@ui-kit/ScrollShadowContainer";
import { type ReactNode, useCallback } from "react";

interface SelectableTableProps<T> {
	data: T[];
	columns: ColumnDef<T>[];
	getRowId: (row: T) => string;
	onRowClick?: (row: T) => void;
	searchPlaceholder?: string;
	searchColumnId?: string;
	onSearchChange?: (value: string) => void;
	toolbarActions?: ReactNode;
	toolbarLeftActions?: ReactNode;
	className?: string;
	onBottomReached?: () => void;
	isLoading?: boolean;
	isLoadingMore?: boolean;
	sortable?: boolean;
	rowSelection: RowSelectionState;
	onRowSelectionChange: (value: RowSelectionState | ((prev: RowSelectionState) => RowSelectionState)) => void;
	rowVersions?: Map<string, number>;
	selectable?: boolean;
	renderEmptyState?: (searchValue: string) => ReactNode;
	serverSorting?: UseSelectableTableArgs<T>["serverSorting"];
	/** Every column keeps its `size`: rows of another page do not move the columns. */
	fixedColumns?: boolean;
}

export const SelectableTable = <T,>(props: SelectableTableProps<T>) => {
	const {
		data,
		onRowClick,
		searchPlaceholder,
		searchColumnId,
		onSearchChange,
		toolbarActions,
		toolbarLeftActions,
		className,
		onBottomReached,
		isLoading,
		isLoadingMore,
		sortable = true,
		rowVersions,
		rowSelection,
		renderEmptyState,
		fixedColumns,
	} = props;

	const { table, allColumns, searchValue, handleSearchChange } = useSelectableTable(props);

	const isServerSearch = Boolean(onSearchChange);
	const showSearchInput = isServerSearch || (Boolean(searchColumnId) && (isLoading || data.length > 0));

	const onRowClickWrap = useCallback((row: Row<T>) => onRowClick?.(row.original), [onRowClick]);

	const toolbarInput = showSearchInput ? (
		<TableToolbarTextInput
			onChange={(event) => handleSearchChange(event.target.value)}
			placeholder={searchPlaceholder ?? t("enterprise.admin.search")}
			value={searchValue}
		/>
	) : undefined;
	const hasToolbar = Boolean(toolbarInput) || Boolean(toolbarActions);

	return (
		<div className={className}>
			{hasToolbar && (
				<HorizontalScrollShadowContainer className="mb-3" contentClassName="items-center gap-3">
					{toolbarInput && (
						<div className="flex min-w-0 flex-1 basis-64 gap-3 [&>*:not(:first-child)]:shrink-0">
							{toolbarInput}
							{toolbarLeftActions}
						</div>
					)}
					<div className="ml-auto flex flex-shrink-0 items-center gap-3">{toolbarActions}</div>
				</HorizontalScrollShadowContainer>
			)}
			{!isLoading && !isLoadingMore && table.getRowModel().rows.length === 0 && renderEmptyState ? (
				renderEmptyState(searchValue)
			) : (
				<TableComponent<T>
					columns={allColumns}
					fixedColumns={fixedColumns}
					isLoading={isLoading}
					isLoadingMore={isLoadingMore}
					onBottomReached={onBottomReached}
					onRowClick={onRowClickWrap}
					rowSelection={rowSelection}
					rowVersions={rowVersions}
					sortable={sortable}
					table={table}
				/>
			)}
			{isLoadingMore && (
				<p className="mt-2 text-xs text-muted-foreground animate-pulse">{t("enterprise.admin.loading-more")}</p>
			)}
		</div>
	);
};
