import { cn } from "@core-ui/utils/cn";
import { useVirtualizer } from "@tanstack/react-virtual";
import { flexRender, type Row, type Table } from "@ui-kit/DataTable";
import { TableBody, TableCell, TableRow } from "@ui-kit/Table";
import type { HTMLAttributes, RefObject } from "react";
import { type CellMerge, layoutRowCells } from "./cellMerges";

interface VirtualTableProps<T> extends HTMLAttributes<HTMLTableElement> {
	table: Table<T>;
	tableContainerRef: RefObject<HTMLDivElement>;
	mergesByRow?: CellMerge[][];
}

const NO_MERGES: CellMerge[] = [];

type VirtualTableRowProps<T> = {
	rows: Row<T>[];
	cells: CellMerge[];
	colCount: number;
	isLast: boolean;
};

const VirtualTableRow = <T,>({ rows, cells, colCount, isLast }: VirtualTableRowProps<T>) => {
	return (
		<TableRow className={isLast ? undefined : "[&>*]:border-b"}>
			{cells.map(({ row, col, rowSpan, colSpan }) => {
				const cell = rows[row].getVisibleCells()[col];
				return (
					<TableCell
						className={cn(
							"break-words",
							col + colSpan < colCount ? "border-r last:border-r" : "border-r-0",
						)}
						colSpan={colSpan > 1 ? colSpan : undefined}
						key={cell.id}
						rowSpan={rowSpan > 1 ? rowSpan : undefined}
					>
						{flexRender(cell.column.columnDef.cell, cell.getContext())}
					</TableCell>
				);
			})}
		</TableRow>
	);
};

export const VirtualizedTableBody = <T,>({ table, tableContainerRef, mergesByRow }: VirtualTableProps<T>) => {
	const { rows } = table.getRowModel();
	const colCount = table.getVisibleLeafColumns().length;
	const rowVirtualizer = useVirtualizer<HTMLDivElement, HTMLTableRowElement>({
		count: rows.length,
		estimateSize: () => 33,
		getScrollElement: () => tableContainerRef.current,
		overscan: 5,
	});
	const virtualItems = rowVirtualizer.getVirtualItems();

	return (
		<TableBody>
			<tr style={{ height: `${virtualItems[0]?.start ?? 0}px` }} />
			{virtualItems.map((entry) => (
				<VirtualTableRow<T>
					cells={layoutRowCells(entry.index, colCount, mergesByRow?.[entry.index] ?? NO_MERGES)}
					colCount={colCount}
					isLast={entry.index === rows.length - 1}
					key={rows[entry.index].id}
					rows={rows}
				/>
			))}
			<tr
				style={{
					height: `${rowVirtualizer.getTotalSize() - (virtualItems[virtualItems.length - 1]?.end ?? 0)}px`,
				}}
			/>
		</TableBody>
	);
};
