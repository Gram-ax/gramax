import { cn } from "@core-ui/utils/cn";
import { TableLoadingRow } from "@ext/enterprise/components/admin/ui-kit/table/TableLoadingRow";
import type { ColumnDef, Table as ReactTable, Row } from "@ui-kit/DataTable";
import { OffsetScrollShadowContainer, useHorizontalScrollShadow } from "@ui-kit/ScrollShadowContainer";
import { Table, TableBody } from "@ui-kit/Table";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { MemoizedTableRow } from "./MemoizedTableRow";
import { TableBodyComponent } from "./TableBodyComponent";
import { TableHeaderComponent } from "./TableHeaderComponent";

const FIXED_COLUMNS_CLASS = "table-fixed [&_td]:!px-2 [&_th]:!px-2 [&_th]:!py-1 [&_th]:whitespace-normal";

export const TABLE_SELECT_COLUMN_CODE = "select";
export const TABLE_EDIT_COLUMN_CODE = "edit";
export const TABLE_DRAGGABLE_COLUMN_CODE = "draggable";

export interface TableComponentProps<T> {
	table: ReactTable<T>;
	columns: ColumnDef<T>[];
	onRowClick?: (row: Row<T>) => void;
	sortable?: boolean;
	onBottomReached?: () => void;
	isLoading?: boolean;
	isLoadingMore?: boolean;
	rowVersions?: Map<string, number>;
	rowSelection?: Record<string, boolean>;
	emptyState?: ReactNode;
	onWholeRowClick?: (row: Row<T>) => void;
	selectedRowId?: string | null;
	/** Every column keeps its `size`: a table wider than its box scrolls sideways instead of squeezing the columns. */
	fixedColumns?: boolean;
	fillHeight?: boolean;
}

export const TableComponent = <T,>(props: TableComponentProps<T>) => {
	const {
		table,
		columns,
		onRowClick,
		sortable,
		onBottomReached,
		isLoading,
		isLoadingMore,
		rowVersions,
		rowSelection,
		emptyState,
		onWholeRowClick,
		selectedRowId,
		fixedColumns,
		fillHeight,
	} = props;
	const containerRef = useRef<HTMLDivElement>(null);
	const sidewaysScrollerRef = useRef<HTMLDivElement>(null);
	useHorizontalScrollShadow(useCallback(() => sidewaysScrollerRef.current, []));
	const [sentinel, setSentinel] = useState<HTMLDivElement | null>(null);
	const loadingMoreRef = useRef(isLoadingMore);
	loadingMoreRef.current = isLoadingMore;

	useEffect(() => {
		if (!onBottomReached || !sentinel || !containerRef.current || isLoadingMore) return;

		const observer = new IntersectionObserver(
			(entries) => {
				if (entries[0]?.isIntersecting && !loadingMoreRef.current) onBottomReached();
			},
			{ root: containerRef.current, threshold: 0 },
		);
		observer.observe(sentinel);
		return () => observer.disconnect();
	}, [onBottomReached, sentinel, isLoadingMore]);

	const renderRow = useCallback(
		(row: Row<T>) => (
			<MemoizedTableRow
				columns={columns}
				isSelected={row.id === selectedRowId}
				key={row.id}
				onRowClick={onRowClick}
				onWholeRowClick={onWholeRowClick}
				row={row}
				rowSelection={rowSelection}
				rowVersions={rowVersions}
			/>
		),
		[columns, onRowClick, onWholeRowClick, selectedRowId, rowVersions, rowSelection],
	);

	const rows = table.getRowModel()?.rows ?? [];
	const hasEmptyState = emptyState != null && rows.length === 0 && !isLoading && !isLoadingMore;

	const fixedWidth = fixedColumns ? columns.reduce((sum, column) => sum + (column.size ?? 0), 0) : undefined;

	return (
		<div
			className={cn(
				"-mx-[var(--table-bleed,0px)] flex max-h-full min-h-0 flex-col overflow-x-auto overflow-y-hidden px-[var(--table-bleed,0px)]",
				(hasEmptyState || fillHeight) && "flex-1",
			)}
			ref={sidewaysScrollerRef}
		>
			<div
				className={cn(
					"flex min-h-0 flex-col rounded-lg overflow-hidden border",
					(hasEmptyState || fillHeight) && "flex-1",
				)}
				style={{ minWidth: fixedWidth }}
			>
				<OffsetScrollShadowContainer
					className={cn("min-h-0 flex-1 [&>div>div]:overflow-visible", hasEmptyState && "[&>div]:h-full")}
					ref={containerRef}
					topOffset={41}
				>
					<Table
						className={cn("text-sm", hasEmptyState && "h-full", fixedColumns && FIXED_COLUMNS_CLASS)}
						containerClassName={cn("border-0 rounded-none", hasEmptyState && "h-full")}
					>
						<TableHeaderComponent
							className="sticky top-0 z-20 bg-primary-bg [box-shadow:0_1px_0_0_hsl(var(--border))] [&_tr]:border-0"
							sortable={sortable}
							table={table}
						/>
						{isLoading || (rows.length === 0 && isLoadingMore) ? (
							<>
								<TableBody>
									<TableLoadingRow colSpan={columns.length} />
								</TableBody>
							</>
						) : (
							<TableBodyComponent
								columns={columns}
								emptyState={emptyState}
								renderRow={renderRow}
								rows={rows}
								sentinelRef={onBottomReached ? setSentinel : undefined}
							/>
						)}
					</Table>
				</OffsetScrollShadowContainer>
			</div>
		</div>
	);
};
