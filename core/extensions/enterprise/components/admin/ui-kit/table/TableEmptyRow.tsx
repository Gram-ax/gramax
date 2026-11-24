import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import type { ColumnDef } from "@ui-kit/DataTable";
import { EmptyState } from "@ui-kit/EmptyState";
import { TableCell, TableRow } from "@ui-kit/Table";
import type { ReactNode } from "react";

interface TableEmptyRowProps<T> {
	columns: ColumnDef<T>[];
	children?: ReactNode;
}

export const TableEmptyRow = <T,>({ columns, children }: TableEmptyRowProps<T>) => {
	return (
		<TableRow className="hover:bg-transparent">
			<TableCell
				className={cn("text-center p-0", children != null ? "h-full" : "h-[84px]")}
				colSpan={columns.length}
			>
				{children ?? <EmptyState className="p-0">{t("empty")}</EmptyState>}
			</TableCell>
		</TableRow>
	);
};
