import t from "@ext/localization/locale/translate";
import { Checkbox, type CheckedState } from "@ui-kit/Checkbox";
import type { ColumnDef } from "@ui-kit/DataTable";
import { Icon } from "@ui-kit/Icon";
import { TABLE_DRAGGABLE_COLUMN_CODE, TABLE_EDIT_COLUMN_CODE, TABLE_SELECT_COLUMN_CODE } from "./TableComponent";
import { TableDraggableButton } from "./TableDraggableButton";

export const selectColumn = <T,>(): ColumnDef<T> => ({
	id: TABLE_SELECT_COLUMN_CODE,
	header: ({ table }) => (
		<div className="[&_input[aria-hidden='true']]:hidden">
			<Checkbox
				aria-label="Select all"
				checked={
					(table.getIsAllPageRowsSelected() ||
						(table.getIsSomePageRowsSelected() && "indeterminate")) as CheckedState
				}
				disabled={!table.getRowModel().rows.some((row) => row.getCanSelect())}
				onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
			/>
		</div>
	),
	cell: ({ row }) => {
		if (!row.getCanSelect()) return null;
		return (
			<div className="[&_input[aria-hidden='true']]:hidden">
				<Checkbox
					aria-label="Select row"
					checked={row.getIsSelected()}
					onCheckedChange={(value) => row.toggleSelected(!!value)}
				/>
			</div>
		);
	},
	size: 32,
	meta: { cellClassName: "!pr-0" },
	enableSorting: false,
	enableHiding: false,
});

export const editColumn = <T,>(): ColumnDef<T> => ({
	id: TABLE_EDIT_COLUMN_CODE,
	cell: () => (
		<button aria-label={t("edit")} className="flex items-center" type="button">
			<Icon className="text-muted" icon="pen" />
		</button>
	),
	size: 32,
	meta: { cellClassName: "cursor-pointer !pr-0" },
	enableSorting: false,
	enableHiding: false,
});

export const dragColumn = <T,>(): ColumnDef<T> => ({
	id: TABLE_DRAGGABLE_COLUMN_CODE,
	cell: () => <TableDraggableButton />,
	meta: { cellClassName: "!pr-0" },
	size: 32,
	enableSorting: false,
	enableHiding: false,
});
