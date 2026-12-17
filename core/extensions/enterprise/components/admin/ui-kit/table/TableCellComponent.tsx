import { cn } from "@core-ui/utils/cn";
import { type Cell, flexRender } from "@ui-kit/DataTable";
import { TableCell } from "@ui-kit/Table";
import { columnWidthStyle } from "./columnWidthStyle";
import { TABLE_DRAGGABLE_COLUMN_CODE, TABLE_EDIT_COLUMN_CODE, TABLE_SELECT_COLUMN_CODE } from "./TableComponent";

type TableCellComponentProps<T> = {
	cell: Cell<T, unknown>;
	onClick?: (e: React.MouseEvent<HTMLTableCellElement>) => void;
};

export function TableCellComponent<T>({ cell, onClick }: TableCellComponentProps<T>) {
	const isControlColumn =
		cell.column.id === TABLE_SELECT_COLUMN_CODE ||
		cell.column.id === TABLE_EDIT_COLUMN_CODE ||
		cell.column.id === TABLE_DRAGGABLE_COLUMN_CODE;

	return (
		<TableCell
			className={cn(
				!isControlColumn && "overflow-hidden whitespace-nowrap text-ellipsis",
				// biome-ignore lint/complexity/useLiteralKeys: idc
				cell.column.columnDef.meta?.["cellClassName"],
			)}
			onClick={onClick}
			style={columnWidthStyle(cell.column.columnDef.size)}
		>
			{flexRender(cell.column.columnDef.cell, cell.getContext())}
		</TableCell>
	);
}
