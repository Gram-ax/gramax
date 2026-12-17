import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { Page } from "@ext/enterprise/types/Page";
import t from "@ext/localization/locale/translate";
import { useCallback, useMemo } from "react";
import { FeedbackReport } from "../FeedbackReport";
import { CommentThreadSheet } from "./CommentThreadSheet";
import { createCommentsColumns } from "./commentsColumns";

const FeedbackCommentsComponent = () => {
	const { getFeedbackComments, getFeedbackCommentThread, deleteFeedbackComment } = useSettings();
	const columns = useMemo(createCommentsColumns, []);
	// A row is the whole discussion: its replies go with it, and a main comment deleted before is not deleted again.
	const deleteThread = useCallback(
		async (id: string) => {
			const report = await getFeedbackCommentThread(id);
			if (!report) return false;
			const { thread } = report;
			const ids = [...thread.replies.map((reply) => reply.id), ...(thread.deleted ? [] : [thread.id])];
			let deleted = true;
			for (const message of ids) if (!(await deleteFeedbackComment(message))) deleted = false;
			return deleted;
		},
		[getFeedbackCommentThread, deleteFeedbackComment],
	);

	return (
		<FeedbackReport
			columns={columns}
			deleteRow={deleteThread}
			kind="comments"
			load={getFeedbackComments}
			page={Page.FEEDBACK_COMMENTS}
			renderSheet={(sheet) => <CommentThreadSheet {...sheet} />}
			searchPlaceholder={t("enterprise.admin.feedback.report.filters.search-comments")}
		/>
	);
};

export default FeedbackCommentsComponent;
