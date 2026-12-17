import Date from "@components/Atoms/Date";
import { ProcessedMark } from "@ext/enterprise/feedback/components/ProcessedMark";
import t from "@ext/localization/locale/translate";
import type { ColumnDef } from "@ui-kit/DataTable";
import { ArticleTitles } from "./ArticleTitles";
import { ReportUser } from "./ReportUser";
import type { ProcessedRow, ReportArticleNames } from "./reportTypes";

/** The only column the reports sort by: GES pages the rows by their date. */
export const DATE_COLUMN = "date";

// The widths are fixed so that a page of other rows, or a reload, does not move the columns.
export const articleColumn = <T extends ReportArticleNames>(): ColumnDef<T> => ({
	id: "title",
	header: t("enterprise.admin.feedback.report.article"),
	size: 200,
	cell: ({ row }) => <ArticleTitles names={row.original} withCatalog />,
});

export const authorColumn = <T,>(userOf: (row: T) => { name: string; mail: string } | null): ColumnDef<T> => ({
	id: "author",
	header: t("enterprise.admin.feedback.report.comments.author"),
	size: 144,
	cell: ({ row }) => {
		const user = userOf(row.original);
		return user && <ReportUser mail={user.mail} name={user.name} />;
	},
});

export const dateColumn = <T,>(dateOf: (row: T) => string): ColumnDef<T> => ({
	id: DATE_COLUMN,
	accessorFn: dateOf,
	header: t("enterprise.admin.feedback.report.date"),
	size: 152,
	// The longest relative date, «в прошлом месяце», fits; anything longer fades as
	// a report text does, and the tooltip keeps the full date.
	cell: ({ row }) => <Date className="line-clamp-1" date={dateOf(row.original)} />,
});

export const processedColumn = <T extends ProcessedRow>(
	onMark: (ids: string[], processed: boolean) => Promise<boolean>,
): ColumnDef<T> => ({
	id: "processed",
	header: t("enterprise.admin.feedback.report.processed"),
	size: 104,
	enableSorting: false,
	// The circle stands under the header's first letter: the button's own inset is taken back.
	cell: ({ row }) => (
		<div className="-ml-2">
			<ProcessedMark
				mark={row.original}
				onMark={(processed) => onMark([row.original.id], processed)}
				processed={row.original.processed}
				view="icon"
			/>
		</div>
	),
});

/** Every column but the date one is drawn as it comes: the rows on the screen are only the pages loaded so far. */
export const unsorted = <T,>(columns: ColumnDef<T>[]): ColumnDef<T>[] =>
	columns.map((column) => (column.id === DATE_COLUMN ? column : { ...column, enableSorting: false }));
