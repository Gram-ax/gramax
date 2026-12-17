import Date from "@components/Atoms/Date";
import t from "@ext/localization/locale/translate";
import type { ReportSheetProps } from "../FeedbackReport";
import { FeedbackSheet, ReportSheetRow } from "../FeedbackSheet";
import type { RatingsReportItem } from "../reportTypes";
import { RatingMark } from "./ratingsColumns";

/** One reader's vote with the whole review, its paragraphs kept. */
export const RatingSheet = ({ row, onClose, onMark, onDelete }: ReportSheetProps<RatingsReportItem>) => (
	<FeedbackSheet
		deletion={
			onDelete && {
				title: t("enterprise.admin.feedback.report.ratings.delete-title"),
				description: t("enterprise.admin.feedback.report.ratings.delete-body"),
				onDelete,
			}
		}
		onClose={onClose}
		onMark={onMark}
		row={row}
		title={t("enterprise.admin.feedback.report.ratings.title")}
	>
		{(vote) => (
			<>
				<ReportSheetRow label={t("enterprise.admin.feedback.report.comments.author")}>
					<span>{vote.author || vote.mail}</span>
					{vote.author && vote.mail && <span className="text-xs text-muted">{vote.mail}</span>}
				</ReportSheetRow>
				<ReportSheetRow label={t("enterprise.admin.feedback.report.ratings.mark")}>
					<RatingMark kind={vote.kind} value={vote.value} />
				</ReportSheetRow>
				<ReportSheetRow label={t("enterprise.admin.feedback.report.date")}>
					<Date date={vote.at} />
				</ReportSheetRow>
				{vote.reason && (
					<ReportSheetRow label={t("enterprise.admin.feedback.report.ratings.reason")} stacked="text">
						{vote.reason}
					</ReportSheetRow>
				)}
			</>
		)}
	</FeedbackSheet>
);
