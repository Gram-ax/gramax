import type { CollisionDetection, DragEndEvent, DragMoveEvent, DragOverEvent, DragStartEvent } from "@dnd-kit/core";
import { arrayMove } from "@dnd-kit/sortable";
import t from "@ext/localization/locale/translate";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { type RefObject, useCallback, useLayoutEffect, useRef, useState } from "react";
import { selectHomeSections, useHomepageLayoutStore } from "../store/homepageLayoutStore";
import {
	type HomeFolder,
	type HomeItem,
	type HomeSections,
	isDrawnItem,
	isHomeFolder,
	isHomeWidget,
} from "../utils/homeLayoutTypes";
import { mergeItems } from "../utils/mergeItems";
import { homepageCollisionDetection } from "./homepageCollisionDetection";
import { GROUP_ID_PREFIX, itemKind, rawIdOf, toHomeItemKind } from "./ids";
import { isOverElement } from "./isOverElement";
import { useHomeDndOptions } from "./sensors";
import type { ActiveDrag, DropIndicator } from "./types";
import { useDropPlacement } from "./useDropPlacement";
import { useHomepageMerge } from "./useHomepageMerge";

const widgetNodeRect = (id: string) =>
	document.querySelector(`[data-widget-id="${window.CSS.escape(id)}"]`)?.getBoundingClientRect() ?? null;

export const useHomepageDnd = (
	sourceSections: HomeSections,
	linkByName: Record<string, CatalogLink>,
	favoritesRef?: RefObject<HTMLElement | null>,
) => {
	const setSections = useHomepageLayoutStore((state) => state.setSections);
	const [activeDrag, setActiveDrag] = useState<ActiveDrag>(null);
	const [dndSections, setDndSections] = useState(sourceSections);

	const dndSectionsRef = useRef(dndSections);
	const hasReorderedRef = useRef(false);
	const overFavorites = useRef(false);
	const collisionDetection = useCallback<CollisionDetection>(
		(args) => {
			overFavorites.current =
				itemKind(String(args.active.id)) !== null && isOverElement(args, favoritesRef?.current);
			return overFavorites.current ? [] : homepageCollisionDetection(args);
		},
		[favoritesRef],
	);

	/**
	 * The only writer of `dndSectionsRef` — keeps the ref and the render state in sync. The write MUST stay
	 * synchronous: `onDragEnd` applies the final placement and then reads the ref on the next line, so deferring
	 * this (`startTransition`, `requestAnimationFrame`, …) would commit a stale layout.
	 */
	const applyDnd = useCallback((next: HomeSections) => {
		if (next === dndSectionsRef.current) return;
		dndSectionsRef.current = next;
		setDndSections(next);
	}, []);

	/** Reads the ref rather than the render state: the placement applies it from a timer, with a stale closure. */
	const reorder = useCallback(
		(updater: (prev: HomeSections) => HomeSections) => {
			hasReorderedRef.current = true;
			applyDnd(updater(dndSectionsRef.current));
		},
		[applyDnd],
	);

	const getDndSections = useCallback(() => dndSectionsRef.current, []);
	const isDrawn = useCallback((item: HomeItem) => isDrawnItem(item, linkByName), [linkByName]);
	const placement = useDropPlacement(getDndSections, isDrawn, reorder);
	const { dropIndicator, track: trackMerge, reset: resetMerge } = useHomepageMerge();
	const dndOptions = useHomeDndOptions();

	useLayoutEffect(() => {
		if (!activeDrag) applyDnd(sourceSections);
	}, [activeDrag, sourceSections, applyDnd]);

	const reorderSections = useCallback(
		(activeId: string, overId: string) => {
			if (!activeId.startsWith(GROUP_ID_PREFIX) || !overId.startsWith(GROUP_ID_PREFIX)) return;
			const fromKey = activeId.slice(GROUP_ID_PREFIX.length);
			const toKey = overId.slice(GROUP_ID_PREFIX.length);
			const prev = dndSectionsRef.current;
			const fromIdx = prev.findIndex((section) => section.id === fromKey);
			const toIdx = prev.findIndex((section) => section.id === toKey);
			if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;
			applyDnd(arrayMove(prev, fromIdx, toIdx));
		},
		[applyDnd],
	);

	const onDragStart = useCallback(
		(event: DragStartEvent) => {
			resetMerge();
			overFavorites.current = false;
			hasReorderedRef.current = false;
			const id = String(event.active.id);
			if (id.startsWith(GROUP_ID_PREFIX)) {
				const key = id.slice(GROUP_ID_PREFIX.length);
				const section = dndSectionsRef.current.find((s) => s.id === key);
				setActiveDrag({ type: "group", key, title: section?.title || t("new-section") });
				return;
			}
			const kind = itemKind(id);
			if (!kind) return;
			const rawId = rawIdOf(id, kind);
			placement.start({ kind, id: rawId });
			if (kind === "card") {
				setActiveDrag({ type: "card", name: rawId });
			} else if (kind === "widget") {
				const widget = dndSectionsRef.current
					.flatMap((section) => section.items)
					.find((item) => isHomeWidget(item) && item.id === rawId);
				const rect = (event.active.rect.current.initial ?? widgetNodeRect(rawId)) as {
					width: number;
					height: number;
				} | null;
				if (widget && isHomeWidget(widget))
					setActiveDrag({ type: "widget", widget, width: rect?.width, height: rect?.height });
			} else {
				const folder = dndSectionsRef.current
					.flatMap((section) => section.items)
					.find((i): i is HomeFolder => isHomeFolder(i) && i.id === rawId);
				if (folder) setActiveDrag({ type: "folder", folder });
			}
		},
		[resetMerge, placement],
	);

	const onDragMove = useCallback(
		(event: DragMoveEvent) => {
			if (!itemKind(String(event.active.id))) return;
			if (overFavorites.current) {
				resetMerge();
				placement.hold();
				return;
			}
			if (trackMerge(event)) {
				placement.hold();
				return;
			}
			placement.move(event.active.rect.current.translated);
		},
		[trackMerge, placement, resetMerge],
	);

	const onDragOver = useCallback(
		(event: DragOverEvent) => {
			if (event.over) reorderSections(String(event.active.id), String(event.over.id));
		},
		[reorderSections],
	);

	const onDragCancel = useCallback(() => {
		placement.cancel();
		resetMerge();
		overFavorites.current = false;
		hasReorderedRef.current = false;
		setActiveDrag(null);
		applyDnd(selectHomeSections(useHomepageLayoutStore.getState()));
	}, [resetMerge, placement, applyDnd]);

	const onDragEnd = useCallback(
		(event: DragEndEvent) => {
			if (overFavorites.current) {
				onDragCancel();
				return;
			}
			const activeId = String(event.active.id);
			if (dropIndicator) placement.cancel();
			else placement.finish();
			const items = dndSectionsRef.current;
			const hasReordered = hasReorderedRef.current;
			hasReorderedRef.current = false;
			resetMerge();
			setActiveDrag(null);

			if (activeId.startsWith(GROUP_ID_PREFIX)) {
				setSections(items);
				return;
			}

			const mergeInto = (target: NonNullable<DropIndicator>) => {
				const name = rawIdOf(activeId, "card");
				const titleOf = (catalog: string) => linkByName[catalog]?.title || catalog;
				const title = `${titleOf(target.targetId)} & ${titleOf(name)}`;
				return mergeItems(items, name, toHomeItemKind(target.targetType), target.targetId, title);
			};
			const merged = dropIndicator ? mergeInto(dropIndicator) : null;
			if (merged) {
				applyDnd(merged);
				setSections(merged);
			} else if (hasReordered) setSections(items);
		},
		[dropIndicator, placement, resetMerge, applyDnd, setSections, linkByName, onDragCancel],
	);

	return {
		dndOptions,
		collisionDetection,
		// the copy catches up a render late: a widget field drawn from it would get its old text back and lose the caret
		dndSections: activeDrag ? dndSections : sourceSections,
		activeDrag,
		dropIndicator,
		onDragStart,
		onDragMove,
		onDragOver,
		onDragCancel,
		onDragEnd,
	};
};
