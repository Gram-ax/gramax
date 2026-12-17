import Date from "@components/Atoms/Date";
import type { CommentDateTime, CommentUser } from "@core-ui/CommentBlock";
import { cn } from "@core-ui/utils/cn";
import { AgentMessageIndicator } from "@ext/agent/components/AgentMessageIndicator";
import t from "@ext/localization/locale/translate";
import { CommentInput } from "@ext/markdown/elements/comment/edit/components/Popover/CommentInput";
import { CommentTitleActions } from "@ext/markdown/elements/comment/edit/components/Popover/CommentTitleActions";
import type { FocusPosition, JSONContent } from "@tiptap/core";
import { Avatar, AvatarFallback, getAvatarFallback } from "@ui-kit/Avatar";
import { Indicator } from "@ui-kit/Indicator";
import { Label } from "@ui-kit/Label";
import { TextOverflowTooltip, Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { type HTMLAttributes, memo, type ReactNode, type RefObject, useCallback, useState } from "react";

interface CommentMessageProps extends Omit<HTMLAttributes<HTMLDivElement>, "content"> {
	index: number;
	user: CommentUser;
	canEdit?: boolean;
	canDelete?: boolean;
	avatarId?: string;
	content?: JSONContent[];
	editable?: boolean;
	date?: CommentDateTime;
	last?: boolean;
	autofocus?: FocusPosition;
	showName?: boolean;
	showAvatar?: boolean;
	containerRef?: RefObject<HTMLDivElement>;
	assistedByAgent?: boolean;
	edited?: boolean;
	maxLength?: number;
	placeholder?: string;
	quote?: ReactNode;
	/** One more button in the title, between «reply» and the menu. */
	titleAction?: ReactNode;
	/** Under the text, in its column: what belongs to the message, as the toggle of its replies. */
	footer?: ReactNode;
	/** Not seen yet: the unread dot of the notification center after the time. */
	unread?: boolean;
	/** The message is gone but its place stays, for its replies: a grey empty avatar, «Комментарий удален» in the text
	 * column, the title's own action kept. */
	deleted?: boolean;
	onReply?: () => void;
	onCancel?: () => void;
	onConfirm: (index: number, content: JSONContent[], hide: boolean) => unknown;
	onDelete?: (index: number) => void;
}

export const CommentMessage = memo((props: CommentMessageProps) => {
	const {
		index,
		user,
		canEdit = false,
		canDelete = false,
		avatarId,
		content,
		date,
		editable = false,
		autofocus = false,
		showName = true,
		showAvatar = true,
		assistedByAgent,
		edited = false,
		maxLength,
		placeholder,
		quote,
		titleAction,
		footer,
		unread,
		deleted = false,
		onReply,
		onCancel,
		onConfirm,
		className,
		onDelete,
		last,
		containerRef,
		...otherProps
	} = props;
	const [isEditing, setIsEditing] = useState(editable);
	const isOldContent = !!content;
	const name = user.name || t("comment-author-you");
	const nameLabel = <Label className="truncate whitespace-nowrap text-primary-fg">{name}</Label>;

	const onConfirmComment = useCallback(
		(content: JSONContent[]) => {
			const saved = onConfirm(index, content, !isOldContent);
			if (!isOldContent) return saved;
			if (!(saved instanceof Promise)) return setIsEditing(false);
			return saved.then((isSaved) => isSaved !== false && setIsEditing(false));
		},
		[onConfirm, index, isOldContent],
	);

	const onCancelComment = useCallback(() => {
		setIsEditing(false);
	}, []);

	return (
		<div
			className={cn(
				"group/message flex w-full transition-colors gap-2 items-center",
				isEditing && "bg-secondary-bg/50 border-t border-secondary-border",
				isEditing && !last && "border-b",
				!showName && !showAvatar ? "px-4 py-3" : "p-3 pl-4",
				className,
			)}
			{...otherProps}
		>
			{showAvatar && (
				<Avatar
					className="shrink-0 self-baseline border-none"
					indicator={
						assistedByAgent && (
							<Tooltip>
								<TooltipTrigger asChild>
									<AgentMessageIndicator className="rounded-bl-none" />
								</TooltipTrigger>
								<TooltipContent>{t("comments.assisted-by-agent")}</TooltipContent>
							</Tooltip>
						)
					}
					size="xs"
				>
					{/* A deleted message keeps an avatar of its own size: the kit's fallback without a person, grey and empty.
					A blank space gives it the text line the initials give, so the stub stands where a name stands. */}
					{deleted ? (
						<AvatarFallback aria-hidden data-testid="deleted-avatar">
							{"\u00a0"}
						</AvatarFallback>
					) : (
						<AvatarFallback uniqueId={avatarId ?? user.mail}>{getAvatarFallback(name)}</AvatarFallback>
					)}
				</Avatar>
			)}
			<div className="flex w-full min-w-0 flex-col gap-1 self-baseline text-left">
				{deleted && (
					<div className="flex h-5 items-center gap-2">
						<span className="truncate text-sm text-muted">{t("article.feedback.comments.deleted")}</span>
						<CommentTitleActions
							action={titleAction}
							canDelete={false}
							canEdit={false}
							onClickEdit={() => {}}
						/>
					</div>
				)}
				{showName && !deleted && (
					<div className="flex h-5 items-center gap-2 text-sm font-medium text-primary-fg">
						{/* A name cut short fades inside its own box: the fade would otherwise run on to the time and take
						the gap before it. */}
						<span className="flex min-w-0 overflow-hidden" data-testid="comment-author">
							{user.mail ? (
								<Tooltip>
									<TooltipTrigger asChild>{nameLabel}</TooltipTrigger>
									<TooltipContent>{user.mail}</TooltipContent>
								</Tooltip>
							) : (
								// Without a mail, as on the portal, the hint only completes a name cut short.
								<TextOverflowTooltip className="text-primary-fg">{name}</TextOverflowTooltip>
							)}
						</span>
						<Date
							className="flex-shrink-0 truncate whitespace-nowrap text-xs font-normal text-muted"
							date={date}
						/>
						{unread && (
							<Indicator
								className="shrink-0 rounded-full bg-status-error"
								data-testid="unread"
								size="xs"
							/>
						)}
						{edited && (
							<span className="flex-shrink-0 whitespace-nowrap text-xs font-normal text-muted">
								{t("article.feedback.comments.edited")}
							</span>
						)}
						<CommentTitleActions
							action={titleAction}
							canDelete={canDelete}
							canEdit={canEdit}
							onClickDelete={onDelete ? () => onDelete(index) : undefined}
							onClickEdit={() => setIsEditing(true)}
							onClickReply={onReply}
						/>
					</div>
				)}
				{!deleted && quote}
				{!deleted && (
					<CommentInput
						autofocus={autofocus || isOldContent}
						containerRef={containerRef}
						content={content}
						editable={isEditing}
						isNewComment={!content}
						maxLength={maxLength}
						onCancel={isOldContent ? onCancelComment : onCancel}
						onConfirm={onConfirmComment}
						placeholder={placeholder}
					/>
				)}
				{footer}
			</div>
		</div>
	);
});
