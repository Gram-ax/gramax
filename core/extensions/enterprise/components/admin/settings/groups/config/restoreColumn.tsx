import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import type { ColumnDef } from "@ui-kit/DataTable";

export const restoreColumn = <T,>(onRestore: (row: T) => void): ColumnDef<T> => ({
	id: "restore",
	header: "",
	cell: ({ row }) => (
		<div className="flex justify-end">
			<Button
				onClick={(e) => {
					e.stopPropagation();
					onRestore(row.original);
				}}
				size="sm"
				startIcon="archive-restore"
				variant="outline"
			>
				{t("enterprise.admin.groups.archive.restore")}
			</Button>
		</div>
	),
});
