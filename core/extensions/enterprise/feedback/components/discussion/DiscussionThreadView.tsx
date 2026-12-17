import { buildSelectionQuote, type TextQuote } from "@components/Article/SearchHandler/logic/selectionAnchor";
import { cn } from "@core-ui/utils/cn";
import { CommentBoundary } from "@ext/enterprise/feedback/components/discussion/CommentBoundary";
import { DiscussionComposer } from "@ext/enterprise/feedback/components/discussion/DiscussionComposer";
import {
	type DiscussionLayout,
	DiscussionMessage,
} from "@ext/enterprise/feedback/components/discussion/DiscussionMessage";
import { ReplyPreview } from "@ext/enterprise/feedback/components/discussion/ReplyPreview";
import { ProcessedMark } from "@ext/enterprise/feedback/components/ProcessedMark";
import { commentElementId } from "@ext/enterprise/feedback/logic/commentElementId";
import { commentText } from "@ext/enterprise/feedback/logic/commentMarkup";
import type { useArticleDiscussion } from "@ext/enterprise/feedback/logic/useArticleDiscussion";
import type { DiscussionComment, DiscussionReader, DiscussionThread } from "@ext/enterprise/feedback/types";
import t from "@ext/localization/locale/translate";
import type { JSONContent } from "@tiptap/core";
import { Button, IconButton } from "@ui-kit/Button";
import { ConfirmMenuItem } from "@ui-kit/ConfirmPopover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { ListCounter } from "@ui-kit/ListCounter";
import { type ReactNode, useCallback, useRef, useState } from "react";

type DiscussionActions = Pick<ReturnType<typeof useArticleDiscussion>, "add" | "edit" | "remove">;

interface DiscussionThreadViewProps {
	thread: DiscussionThread;
	onOpenAnchor?: (quote: TextQuote) => void;
	/** Who replies and how; without it nobody replies or edits, as in the reports of the GES admin. */
	reader?: { me: DiscussionReader; discussion: DiscussionActions };
	/** Without a reader: how the administrator deletes a message. */
	onRemove?: DiscussionActions["remove"];
	/** Marks the discussion as processed; without it, or for a reader who cannot mark, there is no mark. */
	onMarkProcessed?: (id: string, processed: boolean) => Promise<boolean>;
	/** Deletes the replies of a discussion whose main comment is gone: with none left, the discussion goes too. */
	onRemoveThread?: (replyIds: string[]) => Promise<boolean>;
	layout?: DiscussionLayout;
	/** Replies folded under «Ответы: N»; without `onToggleReplies` they are always shown. */
	collapsed?: boolean;
	onToggleReplies?: () => void;
}

/** A message newer than the last mark of the discussion: whoever marked it has not seen it. */
const isAfterMark = ({ processedAt }: DiscussionThread, message: DiscussionComment) =>
	processedAt !== null && message.createdAt > processedAt;

const READ_ONLY: Pick<DiscussionActions, "edit" | "remove"> = { edit: async () => false, remove: async () => false };

/** Moves the reply field so its avatar stands under the replies' avatars: the field's own inset is 12px, a message's
 * is 16px in a panel and none in an article. */
const COMPOSER_OFFSET: Record<DiscussionLayout, string> = { article: "-ml-3", panel: "ml-1", sheet: "-ml-3" };

/** The message answered and, when its text was selected, the fragment the answer quotes. */
type ReplyTarget = { toId: string; quote: TextQuote | null } | null;

/** The fragment selected in the text of this message, or nothing when the selection is not inside it. */
const selectedIn = (message: HTMLElement): TextQuote | null => {
	const selection = window.getSelection();
	const text = message.querySelector<HTMLElement>('[data-testid="comment-editor"]');
	if (!text || !selection?.rangeCount || selection.isCollapsed) return null;
	return buildSelectionQuote(text, selection.getRangeAt(0), 1);
};

export const DiscussionThreadView = ({
	thread,
	onOpenAnchor,
	reader,
	onRemove,
	onMarkProcessed,
	onRemoveThread,
	layout = "article",
	collapsed,
	onToggleReplies,
}: DiscussionThreadViewProps) => {
	const { comment, replies } = thread;
	const { edit, remove } = reader?.discussion ?? { ...READ_ONLY, ...(onRemove && { remove: onRemove }) };
	const [replying, setReplying] = useState<ReplyTarget>(null);
	// The root comment and a reply are answered alike: the answered one is quoted over the field.
	const target = [comment, ...replies].find((message) => message.id === replying?.toId);

	// A press on «Ответить» may drop the selection before the click, so it is read when the press starts.
	const selected = useRef<{ id: string; quote: TextQuote | null } | null>(null);
	const rememberSelection = (id: string, message: HTMLElement) => {
		selected.current = { id, quote: selectedIn(message) };
	};

	// The field of an answer opens among the replies, so it unfolds them for good: they stay after the answer is sent.
	const onReply = useCallback(
		(message: DiscussionComment) => {
			const quote = selected.current?.id === message.id ? selected.current.quote : null;
			if (quote) window.getSelection()?.removeAllRanges();
			setReplying({ toId: message.id, quote });
			if (collapsed) onToggleReplies?.();
		},
		[collapsed, onToggleReplies],
	);
	const closeReply = useCallback(() => setReplying(null), []);

	const onSubmit = useCallback(
		async (content: JSONContent[]) => {
			const saved = await reader.discussion.add({
				content,
				parentId: comment.id,
				replyTo: target?.id,
				quote: target && replying?.quote ? replying.quote : undefined,
			});
			if (saved) setReplying(null);
			return saved;
		},
		[reader, comment.id, target, replying],
	);

	const processedMark = onMarkProcessed && thread.processed !== null && (
		<ProcessedMark
			mark={thread}
			onMark={(processed) => onMarkProcessed(comment.id, processed)}
			processed={thread.processed}
			view="icon"
		/>
	);
	const renderMessage = (
		message: DiscussionComment,
		onReplyTo?: (message: DiscussionComment) => void,
		action?: ReactNode,
		footer?: ReactNode,
		deleted?: boolean,
	) => (
		<CommentBoundary key={message.id}>
			<div
				id={commentElementId(message.id)}
				onPointerDownCapture={(event) => rememberSelection(message.id, event.currentTarget)}
			>
				<DiscussionMessage
					action={action}
					comment={message}
					deleted={deleted}
					footer={footer}
					layout={layout}
					onDelete={remove}
					onEdit={edit}
					onOpenAnchor={onOpenAnchor}
					onReply={onReplyTo}
					unread={isAfterMark(thread, message)}
				/>
			</div>
		</CommentBoundary>
	);
	const onReplyToMain = reader ? onReply : undefined;
	const onReplyToAnswer = comment.deleted ? undefined : onReplyToMain;
	const repliesShown = !(onToggleReplies && collapsed);
	const canRemoveThread = comment.deleted && onRemoveThread && replies.every((reply) => reply.canDelete);
	// Folding the replies folds the field of an answer among them too, as its «cancel» does.
	const toggleReplies = useCallback(() => {
		if (repliesShown) setReplying(null);
		onToggleReplies?.();
	}, [repliesShown, onToggleReplies]);
	const gap = layout === "article" ? "flex flex-col gap-3.5" : "flex flex-col";
	const repliesToggle = onToggleReplies && replies.length > 0 && (
		<RepliesToggle count={replies.length} onClick={toggleReplies} open={repliesShown} />
	);

	return (
		<div className={gap}>
			{renderMessage(
				comment,
				onReplyToAnswer,
				canRemoveThread ? (
					<>
						{processedMark}
						<DeletedThreadMenu
							onRemove={() => onRemoveThread(replies.map((reply) => reply.id))}
							replies={replies.length}
						/>
					</>
				) : (
					processedMark
				),
				repliesToggle,
				comment.deleted,
			)}
			{repliesShown && (replies.length > 0 || replying) && (
				<div className={cn(gap, "pl-8")}>
					{replies.map((reply) => renderMessage(reply, onReplyToAnswer))}
					{replying && (
						<div className={COMPOSER_OFFSET[layout]}>
							<DiscussionComposer
								autofocus
								key={target?.id ?? comment.id}
								me={reader.me}
								onCancel={closeReply}
								onSubmit={onSubmit}
								placeholder={t("article.feedback.comments.reply")}
								quote={
									target && (
										<ReplyPreview
											authorName={target.authorName}
											deleted={false}
											text={replying.quote?.text ?? commentText(target.content)}
										/>
									)
								}
							/>
						</div>
					)}
				</div>
			)}
		</div>
	);
};

/** In the column of the main comment's text, its first letter on the text's first letter. The chevron turns as the
 * one of a folder in the left navigation does (NavigationCollapseChevron). */
const RepliesToggle = ({ count, open, onClick }: { count: number; open: boolean; onClick: () => void }) => (
	<Button aria-expanded={open} className="self-start px-0" onClick={onClick} size="xs" variant="text">
		{t("article.feedback.comments.replies")}
		<ListCounter className="ml-0 text-muted" count={count} indicator={false} />
		<Icon
			className={cn("shrink-0 stroke-[2.5] text-muted transition-transform", open && "rotate-90")}
			icon="chevron-right"
			size="sm"
		/>
	</Button>
);

const DeletedThreadMenu = ({ replies, onRemove }: { replies: number; onRemove: () => Promise<boolean> }) => (
	<DropdownMenu>
		<DropdownMenuTrigger asChild>
			<IconButton aria-label={t("actions")} icon="ellipsis" size="xs" variant="text" />
		</DropdownMenuTrigger>
		<DropdownMenuContent align="end">
			<ConfirmMenuItem
				confirm={{
					title: t("article.feedback.comments.delete-thread-title"),
					description: t("article.feedback.comments.delete-thread-body", { count: String(replies) }),
					confirmText: t("delete"),
					icon: "info",
					status: "error",
				}}
				onConfirm={() => void onRemove()}
				type="danger"
			>
				<Icon icon="trash" />
				{t("article.feedback.comments.delete-thread")}
			</ConfirmMenuItem>
		</DropdownMenuContent>
	</DropdownMenu>
);
