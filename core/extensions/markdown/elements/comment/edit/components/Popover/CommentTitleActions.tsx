import t from "@ext/localization/locale/translate";
import { IconButton } from "@ui-kit/Button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import type { ReactNode } from "react";

interface CommentTitleActionsProps {
	canEdit: boolean;
	canDelete: boolean;
	onClickEdit: () => void;
	onClickDelete?: () => void;
	onClickReply?: () => void;
	/** One more button of the message, between «reply» and the menu. */
	action?: ReactNode;
}

export const CommentTitleActions = (props: CommentTitleActionsProps) => {
	const { canEdit, canDelete, onClickEdit, onClickDelete, onClickReply, action } = props;

	const showDelete = canDelete && Boolean(onClickDelete);
	const showMenu = canEdit || showDelete;
	if (!showMenu && !onClickReply && !action) return null;

	return (
		<div className="flex items-center gap-0.5 ml-auto flex-shrink-0 -mr-1">
			{onClickReply && (
				<IconButton
					aria-label={t("article.feedback.comments.reply")}
					icon="reply"
					onClick={onClickReply}
					size="xs"
					variant="text"
				/>
			)}
			{action}
			{showMenu && (
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<IconButton icon="ellipsis" size="xs" variant="text" />
					</DropdownMenuTrigger>
					{/* Radix hands focus back to the trigger on close, taking it from the edit field that just opened. */}
					<DropdownMenuContent align="start" onCloseAutoFocus={(event) => event.preventDefault()}>
						{canEdit && (
							<DropdownMenuItem onSelect={onClickEdit}>
								<Icon icon="pen" />
								{t("edit2")}
							</DropdownMenuItem>
						)}
						{showDelete && (
							<DropdownMenuItem onSelect={onClickDelete} type="danger">
								<Icon icon="trash" />
								{t("delete")}
							</DropdownMenuItem>
						)}
					</DropdownMenuContent>
				</DropdownMenu>
			)}
		</div>
	);
};
