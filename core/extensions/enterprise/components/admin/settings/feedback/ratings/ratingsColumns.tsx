import type { RatingsReportItem } from "@ext/enterprise/components/admin/settings/feedback/reportTypes";
import t from "@ext/localization/locale/translate";
import type { ColumnDef } from "@ui-kit/DataTable";
import { Icon } from "@ui-kit/Icon";
import { ReportText } from "../ReportText";
import { articleColumn, authorColumn, dateColumn } from "../reportColumns";

/** A mark as the reader gave it: the star and the number of the scale, or the thumb and the yes or the no. */
export const RatingMark = ({ kind, value }: Pick<RatingsReportItem, "kind" | "value">) => (
	<span className="inline-flex items-center gap-1 whitespace-nowrap">
		<Icon icon={kind === "scale" ? "star" : value ? "thumbs-up" : "thumbs-down"} />
		{kind === "scale" ? value : t(value ? "article.feedback.rating.yes" : "article.feedback.rating.no")}
	</span>
);

export const createRatingsColumns = (): ColumnDef<RatingsReportItem>[] => [
	articleColumn(),
	authorColumn((row) => ({ name: row.author, mail: row.mail })),
	{
		id: "mark",
		header: t("enterprise.admin.feedback.report.ratings.mark"),
		size: 72,
		cell: ({ row }) => <RatingMark kind={row.original.kind} value={row.original.value} />,
	},
	{
		id: "reason",
		header: t("enterprise.admin.feedback.report.ratings.reason"),
		size: 160,
		cell: ({ row }) => row.original.reason && <ReportText lines={2}>{row.original.reason}</ReportText>,
	},
	dateColumn((row) => row.at),
];
