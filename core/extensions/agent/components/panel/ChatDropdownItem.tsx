import { cn } from "@core-ui/utils/cn";
import { DropdownMenuItem } from "@ui-kit/Dropdown";
import { type KeyboardEvent, type PointerEvent, useCallback, useEffect, useRef, useState } from "react";
import type { SessionTabItem } from "../types/chat";
import { ChatSessionActions } from "./ChatSessionActions";
import { ChatSessionLabel } from "./ChatSessionLabel";
import { PlainTextInput } from "./PlainTextInput";

type ChatDropdownItemProps = {
	session: SessionTabItem;
	isActive: boolean;
	// id of the row currently being renamed, shared across rows so at most one can edit at a time
	editingSessionId: string | null;
	onEditingChange: (editing: boolean) => void;
	onSelect: (id: string) => void;
	onClose: (id: string) => void;
	onRename: (id: string, title: string) => void;
};

export const ChatDropdownItem = ({
	session,
	isActive,
	editingSessionId,
	onEditingChange,
	onSelect,
	onClose,
	onRename,
}: ChatDropdownItemProps) => {
	const { id, title, createdAt } = session;
	const editing = id === editingSessionId;
	const renameActive = editingSessionId !== null;
	const [draftTitle, setDraftTitle] = useState(title);
	const inputRef = useRef<HTMLInputElement>(null);
	const cancelledRef = useRef(false);

	useEffect(() => {
		if (!editing) return;
		inputRef.current?.focus();
		inputRef.current?.select();
	}, [editing]);

	const startEditing = useCallback(() => {
		setDraftTitle(title);
		onEditingChange(true);
	}, [title, onEditingChange]);

	// keys are stopped here so the menu does not treat typing as its own search or navigation
	const handleKeyDown = useCallback((e: KeyboardEvent<HTMLInputElement>) => {
		e.stopPropagation();
		if (e.key !== "Enter" && e.key !== "Escape") return;
		e.preventDefault();
		cancelledRef.current = e.key === "Escape";
		e.currentTarget.blur();
	}, []);

	// radix focuses a row on hover and hands focus back to the menu when the pointer leaves it, which
	// would blur the rename input being edited on another row, so rows stop that while a rename is
	// open
	const suppressPointerFocus = useCallback((e: PointerEvent<HTMLDivElement>) => e.preventDefault(), []);

	const handleBlur = useCallback(() => {
		const cancelled = cancelledRef.current;
		cancelledRef.current = false;
		onEditingChange(false);

		const nextTitle = draftTitle.trim();
		if (cancelled || !nextTitle) {
			setDraftTitle(title);
			return;
		}
		onRename(id, nextTitle);
	}, [draftTitle, id, title, onRename, onEditingChange]);

	return (
		<DropdownMenuItem
			className={cn(
				"group flex h-7 cursor-pointer items-center gap-2 rounded-xl px-2 py-2 text-xs font-normal",
				isActive && "bg-secondary-border",
			)}
			onPointerLeave={renameActive ? suppressPointerFocus : undefined}
			onPointerMove={renameActive ? suppressPointerFocus : undefined}
			onSelect={editing ? (e) => e.preventDefault() : () => onSelect(id)}
		>
			{editing ? (
				<PlainTextInput
					className="min-w-0 flex-1"
					onBlur={handleBlur}
					onChange={(e) => setDraftTitle(e.target.value)}
					onKeyDown={handleKeyDown}
					ref={inputRef}
					value={draftTitle}
				/>
			) : (
				<>
					<ChatSessionLabel createdAt={createdAt} title={title} />
					<ChatSessionActions onDelete={() => onClose(id)} onRename={startEditing} />
				</>
			)}
		</DropdownMenuItem>
	);
};
