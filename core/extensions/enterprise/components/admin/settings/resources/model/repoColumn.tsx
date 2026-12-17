import {
	matchesCatalogSearch,
	toCatalogRow,
} from "@ext/enterprise/components/admin/settings/resources/model/CatalogRow";
import type { AvailableCatalog } from "@ext/enterprise/types/AvailableCatalog";
import t from "@ext/localization/locale/translate";
import type { AccessorFnColumnDef } from "@ui-kit/DataTable";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";

export const repoColumnId = "repo";

export interface RepoColumnOptions<T> {
	header?: string;
	catalogs: Map<string, AvailableCatalog>;
	getValue: (item: T) => string;
}

export const repoColumn = <T,>({ header, catalogs, getValue }: RepoColumnOptions<T>): AccessorFnColumnDef<T> => {
	const getRow = (item: T) => {
		const repo = getValue(item);
		return toCatalogRow(repo, catalogs.get(repo));
	};

	return {
		id: repoColumnId,
		accessorFn: (item) => getRow(item).title,
		filterFn: (row, _columnId, query: string) => matchesCatalogSearch(getRow(row.original), query),
		header: header ?? t("name"),
		meta: { cellClassName: "w-full" },
		// A zero width plus a full minimum width lets the title fill the cell without widening the table.
		cell: ({ row }) => (
			<TextOverflowTooltip className="w-0 min-w-full text-sm">{getRow(row.original).title}</TextOverflowTooltip>
		),
	};
};
