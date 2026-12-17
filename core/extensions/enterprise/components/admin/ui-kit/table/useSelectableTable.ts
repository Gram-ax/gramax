import { editColumn, selectColumn } from "@ext/enterprise/components/admin/ui-kit/table/columns";
import {
	type ColumnDef,
	getCoreRowModel,
	getFilteredRowModel,
	getSortedRowModel,
	type RowSelectionState,
	type SortingState,
	useReactTable,
} from "@ui-kit/DataTable";
import { useCallback, useMemo, useState } from "react";

export interface UseSelectableTableArgs<T> {
	data: T[];
	columns: ColumnDef<T>[];
	getRowId: (row: T) => string;
	onRowClick?: (row: T) => void;
	searchColumnId?: string;
	onSearchChange?: (value: string) => void;
	sortable?: boolean;
	rowSelection: RowSelectionState;
	onRowSelectionChange: (value: RowSelectionState | ((prev: RowSelectionState) => RowSelectionState)) => void;
	/** False hides the checkbox column: nothing in the table can be acted on. */
	selectable?: boolean;
	/** Sorting done by the server: the table shows it and reports a click instead of sorting the rows itself. */
	serverSorting?: { sorting: SortingState; onSortingChange: (sorting: SortingState) => void };
	enableRowSelection?: (row: T) => boolean;
}

export const useSelectableTable = <T>(args: UseSelectableTableArgs<T>) => {
	const {
		data,
		columns,
		getRowId,
		onRowClick,
		searchColumnId,
		onSearchChange,
		sortable = true,
		rowSelection,
		onRowSelectionChange,
		selectable = true,
		serverSorting,
		enableRowSelection,
	} = args;

	const [ownSorting, setOwnSorting] = useState<SortingState>([]);
	const sorting = serverSorting?.sorting ?? ownSorting;
	const setSorting = useCallback(
		(update: SortingState | ((previous: SortingState) => SortingState)) => {
			const next = typeof update === "function" ? update(sorting) : update;
			if (serverSorting) serverSorting.onSortingChange(next);
			else setOwnSorting(next);
		},
		[serverSorting, sorting],
	);

	const allColumns = useMemo(
		() => [...(selectable ? [selectColumn<T>()] : []), ...(onRowClick ? [editColumn<T>()] : []), ...columns],
		[columns, onRowClick, selectable],
	);

	const table = useReactTable<T>({
		data,
		columns: allColumns,
		getRowId,
		getCoreRowModel: getCoreRowModel(),
		getFilteredRowModel: getFilteredRowModel(),
		...(enableRowSelection && { enableRowSelection: (row) => enableRowSelection(row.original) }),
		...(sortable && {
			...(serverSorting ? { manualSorting: true } : { getSortedRowModel: getSortedRowModel() }),
			onSortingChange: setSorting,
		}),
		onRowSelectionChange,
		state: { rowSelection, ...(sortable && { sorting }) },
		defaultColumn: { size: 0 },
	});

	const isServerSearch = Boolean(onSearchChange);
	const [serverQuery, setServerQuery] = useState("");
	const clientSearchColumn = !isServerSearch && searchColumnId ? table.getColumn(searchColumnId) : undefined;
	const searchValue = isServerSearch ? serverQuery : ((clientSearchColumn?.getFilterValue() as string) ?? "");

	const handleSearchChange = useCallback(
		(value: string | null) => {
			const next = value ?? "";
			if (isServerSearch) {
				setServerQuery(next);
				onSearchChange?.(next);
			} else {
				clientSearchColumn?.setFilterValue(next);
			}
		},
		[isServerSearch, onSearchChange, clientSearchColumn],
	);

	return { table, allColumns, searchValue, handleSearchChange };
};
