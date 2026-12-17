import { AnchorQuote } from "@ext/enterprise/feedback/components/discussion/AnchorQuote";
import { DiscussionComposer } from "@ext/enterprise/feedback/components/discussion/DiscussionComposer";
import { DiscussionThreadView } from "@ext/enterprise/feedback/components/discussion/DiscussionThreadView";
import { MarkAllProcessedButton } from "@ext/enterprise/feedback/components/discussion/MarkAllProcessedButton";
import { SelectionCommentButton } from "@ext/enterprise/feedback/components/SelectionCommentButton";
import { SignInLine } from "@ext/enterprise/feedback/components/SignInLine";
import { countComments, unprocessed } from "@ext/enterprise/feedback/logic/discussion";
import { useArticleDiscussion } from "@ext/enterprise/feedback/logic/useArticleDiscussion";
import { useQuotedComment } from "@ext/enterprise/feedback/logic/useQuotedComment";
import { useRereadOnReturn } from "@ext/enterprise/feedback/logic/useRereadOnReturn";
import { useRevealAnchor } from "@ext/enterprise/feedback/logic/useRevealAnchor";
import { useScrollToComment } from "@ext/enterprise/feedback/logic/useScrollToComment";
import t from "@ext/localization/locale/translate";
import { CountedTabs } from "@ext/review/components/CountedTabs";
import { Button } from "@ui-kit/Button";
import {
	PanelEmptyState,
	PanelEmptyStateDescription,
	PanelEmptyStateIcon,
	PanelEmptyStateTitle,
	PanelHeaderButton,
} from "@ui-kit/FloatingPanel";
import { Icon } from "@ui-kit/Icon";
import { type ReactNode, useCallback, useEffect, useState } from "react";

interface ArticleDiscussionProps {
	placement: "article" | "panel";
	/** The article rating: it shares the heading row, and stands alone when there is no discussion to show. */
	rating?: ReactNode;
	/** Hears the number of live comments still to process, and of all of them, after every read of the discussion. */
	onCount?: (count: number, total: number) => void;
	/** The panel's header: the discussion puts «mark all as processed» there. */
	onHeaderActions?: (actions: ReactNode) => void;
}

export const ArticleDiscussion = ({ placement, rating = null, onCount, onHeaderActions }: ArticleDiscussionProps) => {
	const discussion = useArticleDiscussion();
	const { state, threads, add, reload, markProcessed, markAllProcessed, removeAll } = discussion;
	// The panel counts discussions, not messages: five replies are one discussion to process.
	const toProcess = unprocessed(threads);
	const marks = state?.kind === "ready" && state.canMark;
	const [showAll, setShowAll] = useState(false);
	const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
	const inArticle = placement === "article";
	// The panel of the editor shows what is left to process; the article shows every discussion to everybody.
	const shown = inArticle || !marks || showAll ? threads : toProcess;
	const { quote, composer, startQuote, dropQuote, onSubmit } = useQuotedComment(add);
	const openAnchor = useRevealAnchor();
	useScrollToComment(state?.kind === "ready" ? state : null, reload);
	useRereadOnReturn(reload);
	useEffect(() => {
		if (state?.kind === "ready") onCount?.(toProcess.length, threads.length);
	}, [state, toProcess.length, threads.length, onCount]);

	const toProcessIds = toProcess.map((thread) => thread.comment.id).join(" ");
	const withReplies = shown.filter((thread) => thread.replies.length).map((thread) => thread.comment.id);
	const allExpanded = withReplies.length > 0 && withReplies.every((id) => expanded.has(id));
	const withRepliesKey = withReplies.join(" ");
	useEffect(() => {
		if (!onHeaderActions) return;
		const ids = toProcessIds ? toProcessIds.split(" ") : [];
		const folded = withRepliesKey ? withRepliesKey.split(" ") : [];
		onHeaderActions(
			<>
				{folded.length > 0 && (
					<PanelHeaderButton
						icon={allExpanded ? "chevrons-down-up" : "chevrons-up-down"}
						label={t(
							allExpanded
								? "article.feedback.comments.collapse-all"
								: "article.feedback.comments.expand-all",
						)}
						onClick={() => setExpanded(allExpanded ? new Set() : new Set(folded))}
						size="sm"
					/>
				)}
				{marks && <MarkAllProcessedButton onMark={() => void markAllProcessed(ids)} toProcess={ids.length} />}
			</>,
		);
		return () => onHeaderActions(null);
	}, [onHeaderActions, marks, toProcessIds, withRepliesKey, allExpanded, markAllProcessed]);

	const toggleReplies = useCallback(
		(id: string) =>
			setExpanded((previous) => {
				const next = new Set(previous);
				if (!next.delete(id)) next.add(id);
				return next;
			}),
		[],
	);

	// Under an article the heading and the rating show at once, the rating asking for itself while the discussion loads.
	// The same tree as the loaded discussion's below, so the rating stays mounted and keeps what it loaded.
	if (!state)
		return inArticle ? (
			<>
				<section className="flex flex-col gap-4">
					<ArticleDiscussionHeader rating={rating} />
				</section>
			</>
		) : null;
	if (state.kind === "off") return rating;
	if (state.kind === "guest") return rating ?? <SignInLine />;

	if (!inArticle)
		return (
			<section className="flex min-h-0 flex-1 flex-col">
				{marks && (
					<CountedTabs
						className="px-3 pb-1.5"
						onChange={(value) => setShowAll(value === "all")}
						tabs={[
							{
								value: "unprocessed",
								label: t("article.feedback.comments.unprocessed"),
								count: toProcess.length,
							},
							{ value: "all", label: t("article.feedback.comments.all"), count: threads.length },
						]}
						value={showAll ? "all" : "unprocessed"}
					/>
				)}
				{shown.length ? (
					<div className="flex flex-col pb-3">
						{shown.map((thread) => (
							<DiscussionThreadView
								collapsed={!expanded.has(thread.comment.id)}
								key={thread.comment.id}
								layout="panel"
								onMarkProcessed={markProcessed}
								onOpenAnchor={openAnchor}
								onRemoveThread={removeAll}
								onToggleReplies={() => toggleReplies(thread.comment.id)}
								reader={{ me: state.me, discussion }}
								thread={thread}
							/>
						))}
					</div>
				) : (
					<ReaderCommentsEmptyState onShowAll={threads.length > 0 ? () => setShowAll(true) : undefined} />
				)}
			</section>
		);

	return (
		<>
			<section className="flex flex-col gap-4">
				<ArticleDiscussionHeader count={countComments(threads)} rating={rating} />
				<div ref={composer}>
					<DiscussionComposer
						me={state.me}
						onSubmit={onSubmit}
						quote={quote && <AnchorQuote onCancel={dropQuote} quote={quote} />}
					/>
				</div>
				<div className="mt-3 flex flex-col gap-7 pl-3">
					{shown.map((thread) => (
						<DiscussionThreadView
							key={thread.comment.id}
							onOpenAnchor={openAnchor}
							reader={{ me: state.me, discussion }}
							thread={thread}
						/>
					))}
				</div>
			</section>
			<SelectionCommentButton onComment={startQuote} />
		</>
	);
};

/** «Комментарии» with their number, a loader in its place while they load, and the rating on the right. */
const ArticleDiscussionHeader = ({ count, rating }: { count?: number; rating: ReactNode }) => (
	<div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
		<h2 className="flex items-baseline gap-2 text-lg font-medium">
			{t("article.feedback.comments.title")}
			{count === undefined ? (
				<Icon className="animate-spin self-center text-muted" icon="loader-circle" size="md" />
			) : (
				<span className="font-normal text-muted">{count}</span>
			)}
		</h2>
		{rating}
	</div>
);

/** No discussion in the panel: none under the article yet, or all of them processed and the rest one click away. */
const ReaderCommentsEmptyState = ({ onShowAll }: { onShowAll?: () => void }) => (
	<PanelEmptyState>
		<PanelEmptyStateIcon icon={onShowAll ? "big-check2" : "comment"} />
		<PanelEmptyStateTitle>
			{t(onShowAll ? "article.feedback.comments.all-processed" : "article.feedback.comments.empty-title")}
		</PanelEmptyStateTitle>
		{onShowAll ? (
			<Button className="mt-3" onClick={onShowAll} size="sm" variant="outline">
				{t("article.feedback.comments.show-all")}
			</Button>
		) : (
			<PanelEmptyStateDescription className="max-w-64 whitespace-pre-line">
				{t("article.feedback.comments.empty-description")}
			</PanelEmptyStateDescription>
		)}
	</PanelEmptyState>
);
