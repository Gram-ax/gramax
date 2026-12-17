import resolveModule from "@app/resolveModule/frontend";
import type { TextQuote } from "@components/Article/SearchHandler/logic/selectionAnchor";
import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { quoteLink } from "@ext/enterprise/feedback/logic/quoteLink";
import { toDiscussion } from "@ext/enterprise/feedback/logic/toDiscussion";
import type { DiscussionThread } from "@ext/enterprise/feedback/types";
import t from "@ext/localization/locale/translate";
import { toast } from "@ui-kit/Toast";
import { useCallback, useEffect, useRef, useState } from "react";
import { articlePortalUrl } from "../portalLink";
import type { CommentsReportItem, CommentThread } from "../reportTypes";
import { commentContent } from "./commentContent";

export type CommentThreadState =
	| { kind: "loading" }
	| { kind: "failed" }
	| { kind: "ready"; report: CommentThread; discussion: DiscussionThread };

/** A whole discussion, turned into what the discussion under an article shows; another id starts over, none keeps the last one while the panel slides away. */
export const useCommentThread = (row: CommentsReportItem | null, onChange: () => void) => {
	const { getFeedbackCommentThread, deleteFeedbackComment } = useSettings();
	const threadId = row?.id ?? null;
	const [state, setState] = useState<CommentThreadState>({ kind: "loading" });
	const [version, setVersion] = useState(0);
	const reload = useCallback(() => setVersion((previous) => previous + 1), []);
	const shown = useRef<string | null>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a new version reads the same discussion again
	useEffect(() => {
		if (!threadId) return;
		// A reload of the same discussion keeps it on the screen until the new one comes.
		if (shown.current !== threadId) setState({ kind: "loading" });
		shown.current = threadId;
		let current = true;
		void (async () => {
			const report = await getFeedbackCommentThread(threadId);
			if (!report) return current && setState({ kind: "failed" });
			const [discussion] = await toDiscussion([report.thread], commentContent);
			if (current) setState({ kind: "ready", report, discussion });
		})();
		return () => {
			current = false;
		};
	}, [getFeedbackCommentThread, threadId, version]);

	const remove = useCallback(
		async (id: string) => {
			const deleted = await deleteFeedbackComment(id);
			if (!deleted) {
				toast(t("enterprise.admin.feedback.report.comments.delete-error"), { status: "error" });
				return false;
			}
			reload();
			onChange();
			return true;
		},
		[deleteFeedbackComment, reload, onChange],
	);

	// The replies of a discussion whose main comment is gone, one call each: with none left, the discussion goes too.
	const removeThread = useCallback(
		async (ids: string[]) => {
			let failed = 0;
			for (const id of ids) if (!(await deleteFeedbackComment(id))) failed++;
			if (failed) toast(t("enterprise.admin.feedback.report.comments.delete-error"), { status: "error" });
			reload();
			onChange();
			return failed === 0;
		},
		[deleteFeedbackComment, reload, onChange],
	);

	const articleHref = row && articlePortalUrl(row);
	const openQuote = articleHref
		? (quote: TextQuote) => void resolveModule("openInWeb")(`${articleHref}${quoteLink(quote)}`)
		: undefined;

	return { state, remove, removeThread, openQuote };
};
