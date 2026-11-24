import {
	type ColumnDef,
	getCoreRowModel,
	getSortedRowModel,
	type SortingState,
	useReactTable,
} from "@ui-kit/DataTable";
import { type CSSProperties, forwardRef, type HTMLAttributes, useMemo, useRef, useState } from "react";
import { type CellMerge, groupMergesByRow } from "./cellMerges";
import { VirtualizedTableBody } from "./VirtualTableBody";
import { VirtualTableHeader } from "./VirtualTableHeader";

export type AOAColumn = {
	key: string;
	name: string;
	width?: number;
};

export type Row<T = unknown> = Record<string, T>;

// Excel measures widths in widths of the digit "0", as CSS `ch` does; the cell's px-3 padding comes on top
const CELL_PADDING_PX = 24;

const toCssWidth = (chars: number, cells: number) => `calc(${chars}ch + ${cells * CELL_PADDING_PX}px)`;

const getFileWidths = (columns: AOAColumn[]): number[] | undefined => {
	const widths = columns.map((column) => column.width);
	return widths.length > 0 && widths.every((width): width is number => width !== undefined) ? widths : undefined;
};

const getFixedLayout = (widths: number[]): CSSProperties => {
	const totalChars = widths.reduce((sum, width) => sum + width, 0);
	return { tableLayout: "fixed", width: toCssWidth(totalChars, widths.length) };
};

const FileColumnWidths = ({ columns, widths }: { columns: AOAColumn[]; widths: number[] }) => (
	<colgroup>
		{columns.map((column, i) => (
			<col key={column.key} style={{ width: toCssWidth(widths[i], 1) }} />
		))}
	</colgroup>
);

const TableComponent = forwardRef<HTMLDivElement, HTMLAttributes<HTMLTableElement>>((props, ref) => {
	const { children, className, ...rest } = props;
	return (
		<div className={className} ref={ref}>
			{/* Outer grid edge must stay a shadow: it adds no scroll overflow, so it is clipped rather than doubling the frame */}
			<table
				{...rest}
				className="w-full caption-bottom text-sm shadow-[1px_1px_0_0_hsl(var(--secondary-border))]"
			>
				{children}
			</table>
		</div>
	);
});

export const VirtualTable = ({ rows, columns, merges }: { rows: Row[]; columns: AOAColumn[]; merges: CellMerge[] }) => {
	const [sorting, setSorting] = useState<SortingState>([]);
	const tableContainerRef = useRef<HTMLDivElement>(null);

	const tansformedColumns: ColumnDef<Row>[] = useMemo(
		() =>
			columns.map((column) => ({
				accessorKey: column.key,
				header: column.name,
			})),
		[columns],
	);

	const table = useReactTable({
		data: rows,
		columns: tansformedColumns,
		enableMultiSort: true,
		getCoreRowModel: getCoreRowModel(),
		getSortedRowModel: getSortedRowModel(),
		onSortingChange: setSorting,
		state: {
			sorting,
		},
	});

	const fileWidths = useMemo(() => getFileWidths(columns), [columns]);
	const mergesByRow = useMemo(() => groupMergesByRow(merges, rows.length), [merges, rows.length]);

	return (
		<TableComponent
			className="relative w-full overflow-x-auto bg-secondary-bg text-primary-fg"
			ref={tableContainerRef}
			style={fileWidths ? getFixedLayout(fileWidths) : undefined}
		>
			{fileWidths && <FileColumnWidths columns={columns} widths={fileWidths} />}
			<VirtualTableHeader table={table} />
			<VirtualizedTableBody
				mergesByRow={sorting.length ? undefined : mergesByRow}
				table={table}
				tableContainerRef={tableContainerRef}
			/>
		</TableComponent>
	);
};
