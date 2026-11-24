import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { type RefObject, useEffect, useRef } from "react";
import { useNavigationTreeStoreApi } from "../store/navigationTreeStore";
import { orderByTree, pruneToTopmost } from "../utils/multiSelection";

export type RemoveNavigationItems = (items: ItemLink[]) => Promise<boolean>;

const EDITABLE_SELECTOR = "input, textarea, select, [contenteditable='true']";

export const useNavigationBackspaceDelete = (
	containerRef: RefObject<HTMLElement | null>,
	removeItems: RemoveNavigationItems,
): void => {
	const storeApi = useNavigationTreeStoreApi();
	const deletingRef = useRef(false);
	const removeItemsRef = useRef(removeItems);
	removeItemsRef.current = removeItems;

	useEffect(() => {
		const onKeyDown = async (event: KeyboardEvent) => {
			if (
				event.key !== "Backspace" ||
				event.repeat ||
				event.altKey ||
				event.ctrlKey ||
				event.metaKey ||
				event.shiftKey ||
				deletingRef.current
			)
				return;
			const container = containerRef.current;
			const target = event.target as Element | null;
			if (!container || !target || !container.contains(target)) return;
			if (target.closest(EDITABLE_SELECTOR)) return;

			const state = storeApi.getState();
			if (state.draggedIds.length > 0 || state.isDragLocked) return;

			const selectedIds =
				state.multiSelectedIds.size > 0
					? pruneToTopmost(
							orderByTree(state.multiSelectedIds, state.rootIds, state.childrenMap),
							state.parentMap,
						)
					: [state.selectedId];
			const items = selectedIds.flatMap((id) => (id && state.flatIndex[id] ? [state.flatIndex[id]] : []));
			if (items.length === 0) return;

			event.preventDefault();
			deletingRef.current = true;
			try {
				if (await removeItemsRef.current(items)) storeApi.getState().clearMultiSelected();
			} finally {
				deletingRef.current = false;
			}
		};

		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	}, [containerRef, storeApi]);
};
