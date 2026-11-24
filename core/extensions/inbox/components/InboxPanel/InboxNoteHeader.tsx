import Date from "@components/Atoms/Date";
import ConflictIndicator from "@ext/git/core/GitConflict/components/ConflictIndicator";
import type { InboxArticle } from "@ext/inbox/models/types";
import t from "@ext/localization/locale/translate";
import { ConfirmMenuItem } from "@ui-kit/ConfirmPopover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { MenuItemIconButton } from "@ui-kit/MenuItem";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";

type InboxNoteHeaderProps = {
	note: InboxArticle;
	onDelete: (id: string) => void;
	onEdit: (note: InboxArticle) => void;
};

export const InboxNoteHeader = ({ note, onDelete, onEdit }: InboxNoteHeaderProps) => (
	<div className="flex min-w-0 items-center gap-2 h-5">
		<div className="flex min-w-0 flex-1 items-baseline gap-2">
			<TextOverflowTooltip className="min-w-0 font-medium text-sm">
				{note.title || t("article.no-name")}
			</TextOverflowTooltip>
			{note.hasConflict && (
				<span className="flex shrink-0 self-center">
					<ConflictIndicator />
				</span>
			)}
			<Date className="shrink-0 text-xs text-muted font-normal" date={note.props.date ?? ""} />
		</div>
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<MenuItemIconButton aria-label={t("actions")} icon="ellipsis" />
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end">
				<DropdownMenuItem onSelect={() => onEdit(note)}>
					<Icon icon="pencil" />
					{t("edit2")}
				</DropdownMenuItem>
				<DeleteNoteItem onDelete={() => onDelete(note.id)} />
			</DropdownMenuContent>
		</DropdownMenu>
	</div>
);

const DeleteNoteItem = ({ onDelete }: { onDelete: () => void }) => (
	<ConfirmMenuItem
		confirm={{ title: t("confirm-inbox-note-delete"), confirmText: t("delete"), icon: "trash-2" }}
		onConfirm={onDelete}
		type="danger"
	>
		<Icon icon="trash-2" />
		{t("delete")}
	</ConfirmMenuItem>
);
