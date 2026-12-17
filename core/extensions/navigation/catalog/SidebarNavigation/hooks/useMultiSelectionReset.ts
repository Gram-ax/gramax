import { type RefObject, useEffect } from "react";
import {
	NAVIGATION_ROW_SELECTOR,
	useNavigationTreeStore,
	useNavigationTreeStoreApi,
} from "../store/navigationTreeStore";
import { NAVIGATION_SCROLL_AREA_SELECTOR } from "../utils/constants";

const KEEPS_SELECTION_SELECTOR = [
	NAVIGATION_ROW_SELECTOR,
	// Lies over the edges of the rows: a press beside its «+» is passed to the row under it.
	"[data-sidebar='sidebar-insertion-line']",
	"a",
	"button",
	"input",
	"textarea",
	"select",
	"[role='button']",
	"[role='menuitem']",
	"[contenteditable='true']",
].join(", ");

const isOnScrollbar = (e: PointerEvent, scrollArea: HTMLElement): boolean =>
	e.target === scrollArea &&
	e.clientX >= scrollArea.getBoundingClientRect().left + scrollArea.clientLeft + scrollArea.clientWidth;

export const useMultiSelectionReset = (containerRef: RefObject<HTMLElement | null>): void => {
	const storeApi = useNavigationTreeStoreApi();
	const hasSelection = useNavigationTreeStore((s) => s.multiSelectedIds.size > 0);

	useEffect(() => {
		const scrollArea = containerRef.current?.closest<HTMLElement>(NAVIGATION_SCROLL_AREA_SELECTOR);
		if (!hasSelection || !scrollArea) return;

		const clear = () => storeApi.getState().clearMultiSelected();
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key !== "Escape") return;
			const isNavigationRow = e.target instanceof Element && e.target.matches(NAVIGATION_ROW_SELECTOR);
			// A fading tooltip can consume Escape while focus is already on a navigation row.
			if (e.defaultPrevented && !isNavigationRow) return;
			if (storeApi.getState().draggedIds.length === 0) clear();
		};
		const onPointerDown = (e: PointerEvent) => {
			if (isOnScrollbar(e, scrollArea)) return;
			if (!(e.target as Element).closest(KEEPS_SELECTION_SELECTOR)) clear();
		};

		document.addEventListener("keydown", onKeyDown);
		scrollArea.addEventListener("pointerdown", onPointerDown);
		return () => {
			document.removeEventListener("keydown", onKeyDown);
			scrollArea.removeEventListener("pointerdown", onPointerDown);
		};
	}, [hasSelection, containerRef, storeApi]);
};
