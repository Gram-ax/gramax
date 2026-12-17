import ArticleRefService from "@core-ui/ContextServices/ArticleRef";
import { useRevisionCatalogStore } from "@ext/git/actions/Revisions/logic/store/RevisionCatalogStore";
import type React from "react";
import { useCallback, useRef, useState } from "react";
import { VIEWPORT_PADDING } from "../../../../../../ui-kit/lib/floating";

const HOVER_OPEN_DELAY = 400;
const HOVER_CLOSE_DELAY = 150;
export const REVISION_CARD_WIDTH_REM = 20;

export type RevisionCardSide = "right" | "bottom";

// Radix flips the card to the left of the row when the right lacks room, but a row as wide as the
// window (History maximized) has room on neither side, and the card would shrink to a strip.
// Under the row it is aligned to the row's empty right end, so the rows below stay hoverable.
const getRevisionCardSide = (row: DOMRect): RevisionCardSide => {
	const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
	const cardWidth = REVISION_CARD_WIDTH_REM * rem + VIEWPORT_PADDING;
	const fitsBeside = window.innerWidth - row.right >= cardWidth || row.left >= cardWidth;
	return fitsBeside ? "right" : "bottom";
};

interface UseRevisionListItemPopoverProps {
	onOpen?: () => void;
	onOpenChange?: (open: boolean) => void;
}

export const useRevisionListItemPopover = ({ onOpen, onOpenChange }: UseRevisionListItemPopoverProps) => {
	const articleRef = ArticleRefService.value;
	const triggerRef = useRef<HTMLDivElement>(null);
	const contentRef = useRef<HTMLDivElement>(null);
	const openTimerRef = useRef<ReturnType<typeof setTimeout>>(null);
	const closeTimerRef = useRef<ReturnType<typeof setTimeout>>(null);

	const [open, setOpen] = useState(false);
	const [frozenRect, setFrozenRect] = useState<DOMRect>(null);
	const [side, setSide] = useState<RevisionCardSide>("right");

	const { status } = useRevisionCatalogStore((state) => ({ status: state.status }));

	const cancelTimers = useCallback(() => {
		if (openTimerRef.current) clearTimeout(openTimerRef.current);
		if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
	}, []);

	const handleOpenChange = useCallback(
		(open: boolean) => {
			if (status === "comparing") return;
			setOpen(open);
			onOpenChange?.(open);
			const rect = open ? triggerRef.current?.getBoundingClientRect() : null;
			setFrozenRect(rect);
			if (rect) setSide(getRevisionCardSide(rect));
		},
		[onOpenChange, status],
	);

	const close = useCallback(() => {
		cancelTimers();
		handleOpenChange(false);
	}, [cancelTimers, handleOpenChange]);

	const handleTriggerMouseEnter = useCallback(() => {
		cancelTimers();
		if (status === "comparing") return;
		openTimerRef.current = setTimeout(() => {
			onOpen?.();
			handleOpenChange(true);
		}, HOVER_OPEN_DELAY);
	}, [cancelTimers, handleOpenChange, onOpen, status]);

	const handleTriggerMouseLeave = useCallback(
		(e: React.MouseEvent) => {
			cancelTimers();
			if (contentRef.current?.contains(e.relatedTarget as Node)) return;
			closeTimerRef.current = setTimeout(() => handleOpenChange(false), HOVER_CLOSE_DELAY);
		},
		[cancelTimers, handleOpenChange],
	);

	const handleContentMouseEnter = useCallback(() => {
		cancelTimers();
	}, [cancelTimers]);

	const handleContentMouseLeave = useCallback(
		(e: React.MouseEvent) => {
			cancelTimers();
			if (triggerRef.current?.contains(e.relatedTarget as Node)) return;
			closeTimerRef.current = setTimeout(() => handleOpenChange(false), HOVER_CLOSE_DELAY);
		},
		[cancelTimers, handleOpenChange],
	);

	const onFocusOutside = useCallback((e) => {
		if (articleRef.current?.contains(e.target)) e.preventDefault();
	}, []);

	const onInteractOutside = useCallback((event) => {
		if (triggerRef.current?.contains(event.target)) event.preventDefault();
	}, []);

	return {
		open,
		close,
		frozenRect,
		side,
		triggerRef,
		contentRef,
		handleOpenChange,
		handleTriggerMouseEnter,
		handleTriggerMouseLeave,
		handleContentMouseEnter,
		handleContentMouseLeave,
		onFocusOutside,
		onInteractOutside,
	};
};
