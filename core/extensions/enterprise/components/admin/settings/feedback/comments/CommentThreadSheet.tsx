import { DiscussionThreadView } from "@ext/enterprise/feedback/components/discussion/DiscussionThreadView";
import t from "@ext/localization/locale/translate";
import { Loader } from "@ui-kit/Loader";
import type { ReportSheetProps } from "../FeedbackReport";
import { FeedbackSheet, ReportSheetRow } from "../FeedbackSheet";
import type { CommentsReportItem } from "../reportTypes";
import { useCommentThread } from "./useCommentThread";

/** One discussion under an article, the root comment and its replies, each of them deletable. */
export const CommentThreadSheet = ({ row, onClose, onMark, onChange }: ReportSheetProps<CommentsReportItem>) => {
	const { state, remove, removeThread, openQuote } = useCommentThread(row, onChange);

	return (
		<FeedbackSheet
			onClose={onClose}
			onMark={onMark}
			row={row}
			title={t("enterprise.admin.feedback.report.comments.title")}
		>
			{() => (
				<ReportSheetRow label={t("enterprise.admin.feedback.report.comments.text")} stacked="block">
					<div data-testid="comment-thread">
						{state.kind === "ready" ? (
							<DiscussionThreadView
								layout="sheet"
								onOpenAnchor={openQuote}
								onRemove={remove}
								onRemoveThread={removeThread}
								thread={state.discussion}
							/>
						) : state.kind === "failed" ? (
							<p className="text-muted">{t("article.feedback.comments.deleted")}</p>
						) : (
							<Loader />
						)}
					</div>
				</ReportSheetRow>
			)}
		</FeedbackSheet>
	);
};
