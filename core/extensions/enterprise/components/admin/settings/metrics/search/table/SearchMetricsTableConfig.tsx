import type { SearchSortByColumn, SortOrder } from "@ext/enterprise/components/admin/settings/metrics/filters";
import t from "@ext/localization/locale/translate";
import type { ColumnDef } from "@ui-kit/DataTable";
import { SortableHeader, TruncatedLink, TruncatedText } from "../../view/table/TableHelpers";

export interface SearchMetricsTableRow {
	id: string; // Use normalizedQuery as id
	normalizedQuery: string;
	searchCount: number;
	uniqueVisitors: number;
	ctrPercent: number;
	mostClickedTitle: string | null;
	mostClickedUrl: string | null;
	mostClickedCatalog: string | null;
	mostClickedType: "article" | "catalog";
	avgClickPosition: number;
	refinementPercent: number;
}

export interface SearchTableDataResponse {
	data: SearchMetricsTableRow[];
	nextCursor: string | null;
	hasMore: boolean;
}

export interface SearchSortConfig {
	sortBy: SearchSortByColumn;
	sortOrder: SortOrder;
	onSortChange: (columnKey: SearchSortByColumn) => void;
}

export const createSearchMetricsTableColumns = (sortConfig: SearchSortConfig): ColumnDef<SearchMetricsTableRow>[] => {
	const { sortBy, sortOrder, onSortChange } = sortConfig;

	return [
		{
			accessorKey: "normalizedQuery",
			size: 136,
			header: () => (
				<SortableHeader<SearchSortByColumn>
					align="left"
					columnKey="query"
					currentSortBy={sortBy}
					label={t("metrics.table.search-query")}
					onSortChange={onSortChange}
					sortOrder={sortOrder}
				/>
			),
			cell: ({ row }) => <TruncatedText className="text-left" text={row.original.normalizedQuery} />,
		},
		{
			accessorKey: "mostClickedTitle",
			size: 142,
			header: () => (
				<SortableHeader<SearchSortByColumn>
					align="left"
					columnKey="mostClickedTitle"
					currentSortBy={sortBy}
					label={t("metrics.table.most-clicked-item")}
					onSortChange={onSortChange}
					sortOrder={sortOrder}
				/>
			),
			cell: ({ row }) => {
				const { mostClickedTitle, mostClickedUrl, mostClickedType } = row.original;

				if (!mostClickedTitle || !mostClickedUrl) return <span className="text-muted">—</span>;

				const text =
					mostClickedType === "catalog"
						? `${mostClickedTitle} (${t("metrics.table.catalog")})`
						: mostClickedTitle;

				return <TruncatedLink href={mostClickedUrl} text={text} />;
			},
		},
		{
			accessorKey: "searchCount",
			size: 82,
			header: () => (
				<SortableHeader<SearchSortByColumn>
					align="right"
					columnKey="searchCount"
					currentSortBy={sortBy}
					label={t("metrics.table.search-count")}
					onSortChange={onSortChange}
					sortOrder={sortOrder}
				/>
			),
			cell: ({ row }) => <div className="text-right">{row.original.searchCount.toLocaleString()}</div>,
		},
		{
			accessorKey: "uniqueVisitors",
			size: 122,
			header: () => (
				<SortableHeader<SearchSortByColumn>
					align="right"
					columnKey="uniqueVisitors"
					currentSortBy={sortBy}
					label={t("metrics.table.unique-visitors")}
					onSortChange={onSortChange}
					sortOrder={sortOrder}
				/>
			),
			cell: ({ row }) => <div className="text-right">{row.original.uniqueVisitors.toLocaleString()}</div>,
		},
		{
			accessorKey: "ctrPercent",
			size: 60,
			header: () => (
				<SortableHeader<SearchSortByColumn>
					align="right"
					columnKey="ctrPercent"
					currentSortBy={sortBy}
					label={t("metrics.table.ctr-percent")}
					onSortChange={onSortChange}
					sortOrder={sortOrder}
					tooltip={t("metrics.table.tooltips.ctr-percent")}
				/>
			),
			cell: ({ row }) => <div className="text-right">{Math.round(row.original.ctrPercent)}%</div>,
		},
		{
			accessorKey: "avgClickPosition",
			size: 80,
			header: () => (
				<SortableHeader<SearchSortByColumn>
					align="right"
					columnKey="avgClickPosition"
					currentSortBy={sortBy}
					label={t("metrics.table.avg-click-position")}
					onSortChange={onSortChange}
					sortOrder={sortOrder}
					tooltip={t("metrics.table.tooltips.avg-click-position")}
				/>
			),
			cell: ({ row }) => (
				<div className="text-right">
					{row.original.avgClickPosition > 0 ? Math.ceil(row.original.avgClickPosition) : "—"}
				</div>
			),
		},
		{
			accessorKey: "refinementPercent",
			size: 98,
			header: () => (
				<SortableHeader<SearchSortByColumn>
					align="right"
					columnKey="refinementPercent"
					currentSortBy={sortBy}
					label={t("metrics.table.refinement-rate-percent")}
					onSortChange={onSortChange}
					sortOrder={sortOrder}
					tooltip={t("metrics.table.tooltips.refinement-rate-percent")}
				/>
			),
			cell: ({ row }) => <div className="text-right">{Math.round(row.original.refinementPercent)}%</div>,
		},
	];
};
