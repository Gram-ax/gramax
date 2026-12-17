import type { TextQuote } from "@components/Article/SearchHandler/logic/selectionAnchor";
import { cn } from "@core-ui/utils/cn";
import { AnchorQuote } from "@ext/enterprise/feedback/components/discussion/AnchorQuote";
import { ReplyPreview } from "@ext/enterprise/feedback/components/discussion/ReplyPreview";
import { COMMENT_MAX_LENGTH } from "@ext/enterprise/feedback/logic/commentMarkup";
import type { DiscussionComment } from "@ext/enterprise/feedback/types";
import { CommentMessage } from "@ext/markdown/elements/comment/edit/components/Popover/CommentMessage";
import type { JSONContent } from "@tiptap/core";
import { memo, type ReactNode, useCallback, useMemo } from "react";

interface DiscussionMessageProps {
	comment: DiscussionComment;
	onEdit: (id: string, content: JSONContent[]) => Promise<boolean>;
	onDelete: (id: string) => void;
	/** Without it the quote is not a link: there is no article to open. */
	onOpenAnchor?: (quote: TextQuote) => void;
	onReply?: (comment: DiscussionComment) => void;
	/** One more button in the title: the «processed» mark of the main comment. */
	action?: ReactNode;
	/** Under the text, in its column. */
	footer?: ReactNode;
	/** Marked as the notification center marks what is not read yet. */
	unread?: boolean;
	/** A main comment that is gone: its place stays in the same columns, for its replies. */
	deleted?: boolean;
	layout?: DiscussionLayout;
}

/**
 * Where a discussion stands: under an article it has no padding of its own; in a floating panel it keeps the padding
 * of the editor's comments; in a sheet of the GES admin it keeps their rhythm, its left edge on the sheet's fields.
 */
export type DiscussionLayout = "article" | "panel" | "sheet";

const MESSAGE_PADDING: Record<DiscussionLayout, string> = { article: "p-0", panel: "", sheet: "px-0" };
export const DiscussionMessage = memo(
	({
		comment,
		onEdit,
		onDelete,
		onOpenAnchor,
		onReply,
		action,
		footer,
		unread,
		deleted,
		layout = "article",
	}: DiscussionMessageProps) => {
		const user = useMemo(() => ({ mail: "", name: comment.authorName }), [comment.authorName]);
		const { replyTo, quote: anchor } = comment;

		const onConfirm = useCallback(
			(_: number, content: JSONContent[]) => onEdit(comment.id, content),
			[onEdit, comment.id],
		);
		const onDeleteComment = useCallback(() => onDelete(comment.id), [onDelete, comment.id]);
		const onReplyToComment = useMemo(() => onReply && (() => onReply(comment)), [onReply, comment]);
		const quote = useMemo(() => {
			// A reply quotes the message it answers: the fragment selected in it, or else its text.
			if (replyTo)
				return (
					<ReplyPreview
						authorName={replyTo.authorName}
						deleted={replyTo.deleted}
						text={anchor?.text ?? replyTo.text}
					/>
				);
			return anchor && <AnchorQuote onOpen={onOpenAnchor && (() => onOpenAnchor(anchor))} quote={anchor} />;
		}, [anchor, replyTo, onOpenAnchor]);

		return (
			<CommentMessage
				avatarId={comment.authorKey}
				canDelete={comment.canDelete}
				canEdit={comment.canEdit}
				className={cn("border-0", MESSAGE_PADDING[layout])}
				content={comment.content}
				date={comment.createdAt}
				deleted={deleted}
				edited={comment.editedAt !== null}
				footer={footer}
				index={1}
				// The editor takes its text when it is created, so a saved edit starts it over with the text GES holds.
				key={comment.editedAt}
				maxLength={COMMENT_MAX_LENGTH}
				onConfirm={onConfirm}
				onDelete={onDeleteComment}
				onReply={onReplyToComment}
				quote={quote}
				titleAction={action}
				unread={unread}
				user={user}
			/>
		);
	},
);
