import { ChatSearchResultList } from "@ext/agent/components/search/ChatSearchResultList";
import type { ChatSearchFragment } from "@ext/agent/components/search/chatSearchResults";
import { useChatHistorySearch } from "@ext/agent/components/search/useChatHistorySearch";
import { requestMessageJump } from "@ext/agent/components/store/ChatStore";
import t from "@ext/localization/locale/translate";
import { DropdownMenuEmptyItem, DropdownMenuSearchItem, DropdownMenuSeparator } from "@ui-kit/Dropdown";
import { PanelHeaderMenu } from "@ui-kit/FloatingPanel";
import { ScrollShadowContainer } from "@ui-kit/ScrollShadowContainer";
import { useCallback, useMemo, useRef, useState } from "react";
import type { SessionTabItem } from "../types/chat";
import { ChatDropdownItem } from "./ChatDropdownItem";

type ChatDropdownProps = {
	sessions: SessionTabItem[];
	activeId: string | null;
	onSelect: (id: string) => void;
	onClose: (id: string) => void;
	onRename: (id: string, title: string) => void;
};

const CONTENT_CLASS = "max-h-[min(32rem,calc(100vh-6rem))] overflow-hidden rounded-2xl";

export const ChatDropdown = ({ sessions, activeId, onSelect, onClose, onRename }: ChatDropdownProps) => {
	const triggerRef = useRef<HTMLButtonElement | null>(null);
	const [layout, setLayout] = useState({ alignOffset: 0, width: 288 });
	const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
	const {
		search,
		setSearch,
		contentRef,
		inputRef,
		handleContentKeyDown,
		handleInputKeyDown,
		isSearching,
		isPending,
		isFailed,
		results,
		takeSnapshot,
	} = useChatHistorySearch();
	const visibleSessions = useMemo(() => sessions.filter((session) => session.hasUserMessage), [sessions]);

	const openMessage = useCallback(
		(id: string, fragment: ChatSearchFragment) => {
			requestMessageJump({ sessionId: id, ts: fragment.ts, turnTs: fragment.turnTs });
			onSelect(id);
		},
		[onSelect],
	);

	const handleOpenChange = useCallback(
		(open: boolean) => {
			if (!open) {
				setEditingSessionId(null);
				return;
			}

			takeSnapshot();
			const trigger = triggerRef.current;
			const panel = trigger?.closest<HTMLElement>("[data-floating-panel-id]");
			if (!trigger || !panel) return;

			setLayout(getDropdownLayout(panel.getBoundingClientRect(), trigger.getBoundingClientRect(), 16));
		},
		[takeSnapshot],
	);

	// escape belongs to the row being renamed, not to the menu
	const onEscapeKeyDown = (e: KeyboardEvent) => {
		if (editingSessionId) e.preventDefault();
	};

	return (
		<PanelHeaderMenu
			contentProps={{
				align: "start",
				alignOffset: layout.alignOffset,
				className: CONTENT_CLASS,
				onCloseAutoFocus: (e) => e.preventDefault(),
				onEscapeKeyDown,
				onKeyDown: handleContentKeyDown,
				ref: contentRef,
				sideOffset: 8,
				style: { width: layout.width },
			}}
			icon="history"
			label={t("agent.tooltips.history")}
			onOpenChange={handleOpenChange}
			subContentProps={{
				className: CONTENT_CLASS,
				onEscapeKeyDown,
				onKeyDown: handleContentKeyDown,
				style: { width: layout.width },
			}}
			triggerRef={triggerRef}
		>
			<DropdownMenuSearchItem
				onChange={(e) => setSearch(e.target.value)}
				onClick={(e) => e.stopPropagation()}
				onKeyDown={handleInputKeyDown}
				onPointerEnter={(e) => e.currentTarget.focus()}
				placeholder={t("agent.history.search-placeholder")}
				ref={inputRef}
				value={search}
			/>
			<DropdownMenuSeparator />
			<ScrollShadowContainer className="max-h-96">
				{isSearching ? (
					<ChatSearchResultList
						isFailed={isFailed}
						isPending={isPending}
						onOpenMessage={openMessage}
						onOpenSession={onSelect}
						results={results}
					/>
				) : visibleSessions.length === 0 ? (
					<DropdownMenuEmptyItem>{t("agent.history.empty")}</DropdownMenuEmptyItem>
				) : (
					visibleSessions.map((session) => (
						<ChatDropdownItem
							editingSessionId={editingSessionId}
							isActive={session.id === activeId}
							key={session.id}
							onClose={onClose}
							onEditingChange={(editing) => setEditingSessionId(editing ? session.id : null)}
							onRename={onRename}
							onSelect={onSelect}
							session={session}
						/>
					))
				)}
			</ScrollShadowContainer>
		</PanelHeaderMenu>
	);
};

type HorizontalRect = Pick<DOMRect, "left" | "width">;

export const getDropdownLayout = (panel: HorizontalRect, trigger: Pick<DOMRect, "left">, inset: number) => ({
	alignOffset: panel.left + inset - trigger.left,
	width: Math.max(288, panel.width - inset * 2),
});
