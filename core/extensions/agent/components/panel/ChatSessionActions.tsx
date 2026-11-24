import t from "@ext/localization/locale/translate";
import { useDropdownMenuAnchoredPopover } from "@ui-kit/Dropdown/DropdownMenuAnchoredPopover";
import { Icon } from "@ui-kit/Icon";
import { MenuItem, MenuItemIconButton } from "@ui-kit/MenuItem";
import { PopoverContent } from "@ui-kit/Popover";
import { type KeyboardEvent, type PointerEvent, useState } from "react";

type ChatSessionActionsProps = {
	onRename: () => void;
	onDelete: () => void;
};

const OPEN_KEYS = ["Enter", " "];

export const ChatSessionActions = ({ onRename, onDelete }: ChatSessionActionsProps) => {
	const openPopover = useDropdownMenuAnchoredPopover();
	const [open, setOpen] = useState(false);

	const openActions = (anchor: HTMLElement) => {
		setOpen(true);
		openPopover({
			anchor,
			onClose: () => setOpen(false),
			render: ({ close, contentRef }) => (
				<PopoverContent
					align="end"
					className="p-1"
					onCloseAutoFocus={(e) => e.preventDefault()}
					onFocusOutside={(e) => e.preventDefault()}
					ref={contentRef}
					role="menu"
				>
					<MenuItem
						onClick={() => {
							close();
							onRename();
						}}
						role="menuitem"
					>
						<Icon icon="pencil" />
						{t("agent.tooltips.rename-session")}
					</MenuItem>
					<MenuItem
						className="hover:text-status-error-hover"
						onClick={() => {
							close();
							onDelete();
						}}
						role="menuitem"
					>
						<Icon icon="trash-2" />
						{t("agent.tooltips.delete-session")}
					</MenuItem>
				</PopoverContent>
			),
		});
	};

	const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
		if (event.button !== 0 || open) return;
		event.preventDefault();
		openActions(event.currentTarget);
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
		if (!OPEN_KEYS.includes(event.key)) return;
		event.preventDefault();
		event.stopPropagation();
		if (!open) openActions(event.currentTarget);
	};

	return (
		<MenuItemIconButton
			aria-expanded={open}
			aria-haspopup="menu"
			aria-label={t("actions")}
			className="size-5 p-1"
			icon="ellipsis"
			onClick={(event) => event.stopPropagation()}
			onKeyDown={handleKeyDown}
			onPointerDown={handlePointerDown}
		/>
	);
};
