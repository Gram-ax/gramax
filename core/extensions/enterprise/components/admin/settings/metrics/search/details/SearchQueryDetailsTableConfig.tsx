import type { SortOrder } from "@ext/enterprise/components/admin/settings/metrics/filters";
import t from "@ext/localization/locale/translate";
import type { ColumnDef } from "@ui-kit/DataTable";
import { SortableHeader, TruncatedLink, TruncatedText } from "../../view/table/TableHelpers";

export interface SearchQueryDetailRow {
	articleTitle: string;
	articleUrl: string;
	catalogName: string;
	isRecommended: boolean;
	clicks: number;
	ctr: number;
	avgPosition: number;
}

export type SearchQueryDetailSortByColumn =
	| "catalogName"
	| "articleTitle"
	| "isRecommended"
	| "clicks"
	| "ctr"
	| "avgPosition";

export interface SearchQueryDetailSortConfig {
	sortBy: SearchQueryDetailSortByColumn;
	sortOrder: SortOrder;
	onSortChange: (columnKey: SearchQueryDetailSortByColumn) => void;
}

export const createSearchQueryDetailsTableColumns = (
	sortConfig: SearchQueryDetailSortConfig,
): ColumnDef<SearchQueryDetailRow>[] => {
	const { sortBy, sortOrder, onSortChange } = sortConfig;
	return [
		{
			accessorKey: "catalogName",
			size: 150,
			header: () => (
				<SortableHeader<SearchQueryDetailSortByColumn>
					align="left"
					columnKey="catalogName"
					currentSortBy={sortBy}
					label={t("metrics.table.catalog")}
					onSortChange={onSortChange}
					sortOrder={sortOrder}
				/>
			),
			cell: ({ row }) => (
				<TruncatedText
					className="text-left"
					text={row.original.catalogName || t("metrics.table.not-specified")}
				/>
			),
		},
		{
			accessorKey: "articleTitle",
			size: 200,
			header: () => (
				<SortableHeader<SearchQueryDetailSortByColumn>
					align="left"
					columnKey="articleTitle"
					currentSortBy={sortBy}
					label={t("metrics.table.article")}
					onSortChange={onSortChange}
					sortOrder={sortOrder}
				/>
			),
			cell: ({ row }) => (
				<TruncatedLink
					href={row.original.articleUrl}
					text={row.original.articleTitle || t("metrics.table.not-specified")}
				/>
			),
		},
		{
			accessorKey: "isRecommended",
			size: 104,
			header: () => (
				<SortableHeader<SearchQueryDetailSortByColumn>
					align="left"
					columnKey="isRecommended"
					currentSortBy={sortBy}
					label={t("metrics.table.pinned")}
					onSortChange={onSortChange}
					sortOrder={sortOrder}
				/>
			),
			cell: ({ row }) => (
				<div className="text-left">
					{row.original.isRecommended ? t("metrics.table.yes") : t("metrics.table.no")}
				</div>
			),
		},
		{
			accessorKey: "clicks",
			size: 70,
			header: () => (
				<SortableHeader<SearchQueryDetailSortByColumn>
					align="right"
					columnKey="clicks"
					currentSortBy={sortBy}
					label={t("metrics.table.clicks")}
					onSortChange={onSortChange}
					sortOrder={sortOrder}
				/>
			),
			cell: ({ row }) => <div className="text-right">{row.original.clicks.toLocaleString()}</div>,
		},
		{
			accessorKey: "ctr",
			size: 60,
			header: () => (
				<SortableHeader<SearchQueryDetailSortByColumn>
					align="right"
					columnKey="ctr"
					currentSortBy={sortBy}
					label={t("metrics.table.ctr-percent")}
					onSortChange={onSortChange}
					sortOrder={sortOrder}
					tooltip={t("metrics.table.tooltips.ctr-percent")}
				/>
			),
			cell: ({ row }) => <div className="text-right">{Math.round(row.original.ctr)}%</div>,
		},
		{
			accessorKey: "avgPosition",
			size: 136,
			header: () => (
				<SortableHeader<SearchQueryDetailSortByColumn>
					align="right"
					columnKey="avgPosition"
					currentSortBy={sortBy}
					label={t("metrics.table.avg-position")}
					onSortChange={onSortChange}
					sortOrder={sortOrder}
					tooltip={t("metrics.table.tooltips.avg-click-position")}
				/>
			),
			cell: ({ row }) => <div className="text-right">{Math.ceil(row.original.avgPosition)}</div>,
		},
	];
};
