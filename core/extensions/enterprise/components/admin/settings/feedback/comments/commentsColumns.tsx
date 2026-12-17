import type { CommentsReportItem } from "@ext/enterprise/components/admin/settings/feedback/reportTypes";
import t from "@ext/localization/locale/translate";
import type { ColumnDef } from "@ui-kit/DataTable";
import { ReportText } from "../ReportText";
import { articleColumn, authorColumn, dateColumn } from "../reportColumns";

export const createCommentsColumns = (): ColumnDef<CommentsReportItem>[] => [
	articleColumn(),
	authorColumn((row) => (row.deleted ? null : { name: row.author, mail: row.mail })),
	{
		accessorKey: "text",
		header: t("enterprise.admin.feedback.report.comments.text"),
		size: 160,
		cell: ({ row }) =>
			row.original.deleted ? (
				<ReportText className="text-muted">{t("article.feedback.comments.deleted")}</ReportText>
			) : (
				<ReportText lines={2}>{row.original.text}</ReportText>
			),
	},
	{
		accessorKey: "replies",
		header: t("enterprise.admin.feedback.report.comments.replies"),
		size: 72,
		cell: ({ row }) => row.original.replies,
	},
	dateColumn((row) => row.lastAt),
];
