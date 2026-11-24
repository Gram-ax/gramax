import { CatalogCell } from "@ext/enterprise/components/admin/settings/resources/CatalogCell";
import {
	type CatalogRow,
	matchesCatalogSearch,
} from "@ext/enterprise/components/admin/settings/resources/model/CatalogRow";
import t from "@ext/localization/locale/translate";
import type { ColumnDef } from "@ui-kit/DataTable";

export const catalogColumnId = "catalog";

export const catalogColumn = <T,>({ getRow }: { getRow: (item: T) => CatalogRow }): ColumnDef<T> => ({
	id: catalogColumnId,
	accessorFn: (item) => getRow(item).title,
	filterFn: (row, _columnId, query: string) => matchesCatalogSearch(getRow(row.original), query),
	header: t("name"),
	cell: ({ row }) => <CatalogCell row={getRow(row.original)} />,
});
