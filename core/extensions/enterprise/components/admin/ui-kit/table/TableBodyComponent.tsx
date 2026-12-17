import { cn } from "@core-ui/utils/cn";
import type { ColumnDef, Row } from "@ui-kit/DataTable";
import { TableBody } from "@ui-kit/Table";
import type { ReactNode, Ref } from "react";
import { TableEmptyRow } from "./TableEmptyRow";

type TableBodyComponentProps<T> = {
	rows: Row<T>[];
	columns: ColumnDef<T>[];
	renderRow: (row: Row<T>) => React.ReactNode;
	sentinelRef?: Ref<HTMLDivElement>;
	emptyState?: ReactNode;
};

export const TableBodyComponent = <T,>(props: TableBodyComponentProps<T>) => {
	const { rows, columns, renderRow, sentinelRef, emptyState } = props;
	return (
		// The kit takes the line off the cells of the last row; with the sentinel last, the row above it is the last one seen.
		<TableBody className={cn(sentinelRef && "[&_tr:nth-last-child(2)>*]:border-b-0")}>
			{rows.length ? (
				rows.map((row) => renderRow(row))
			) : (
				<TableEmptyRow columns={columns}>{emptyState}</TableEmptyRow>
			)}
			{sentinelRef && (
				<tr aria-hidden className="border-0">
					<td className="p-0" colSpan={columns.length}>
						<div className="h-px" ref={sentinelRef} />
					</td>
				</tr>
			)}
		</TableBody>
	);
};
