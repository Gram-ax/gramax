import type { DragMoveEvent } from "@dnd-kit/core";
import type { RefObject } from "react";
import { useCallback } from "react";
import { isAllowedDrop, navigationTreeStore } from "../store/navigationTreeStore";
import { parseBeforeItemSlotId } from "../utils/beforeItemSlot";
import { DropMode, isGroupSlotMode } from "../utils/dropMode";
import { getDropMode } from "../utils/getDropMode";
import { groupIdFromSlotMode, lastSlotId, parseGroupSlotId } from "../utils/groupSlotId";
import { resolveAfterDropTarget } from "../utils/resolveAfterDropTarget";
import { isInvalidTarget } from "../utils/treeWalk";
import { useNavigationDndBase } from "./useNavigationDndBase";

export const useNavigationDnd = (containerRef: RefObject<HTMLDivElement | null>) => {
	const {
		sensors,
		onDragStart,
		onDragCancel,
		finishDrag,
		setDragTarget,
		startAutoScroll,
		cancelAutoExpand,
		scheduleAutoExpand,
		trackPointer,
	} = useNavigationDndBase(containerRef);

	const onDragMove = useCallback(
		({ activatorEvent, delta, over }: DragMoveEvent) => {
			const state = navigationTreeStore.getState();
			const { childrenMap, rootIds, parentMap, expanded, draggedIds } = state;
			const { x: pointerX, y: pointerY } = trackPointer({ activatorEvent, delta });
			startAutoScroll();

			if (!over) {
				const isBelowContainer = pointerY >= (containerRef.current?.getBoundingClientRect().bottom ?? Infinity);

				if (isBelowContainer) {
					const lastGroupId = rootIds[rootIds.length - 1];
					if (lastGroupId) {
						const invalid = isInvalidTarget(parentMap, draggedIds, lastGroupId);
						setDragTarget(
							invalid
								? null
								: { anchorId: lastSlotId(lastGroupId), parentId: null, mode: DropMode.LastRoot },
						);
						cancelAutoExpand();
						return;
					}
				}

				setDragTarget(null);
				cancelAutoExpand();
				return;
			}

			const overId = String(over.id);
			const beforeItemId = parseBeforeItemSlotId(overId);
			if (beforeItemId) {
				const invalid = isInvalidTarget(parentMap, draggedIds, beforeItemId);
				cancelAutoExpand();
				setDragTarget(
					invalid
						? null
						: { anchorId: beforeItemId, parentId: parentMap[beforeItemId] ?? null, mode: DropMode.Before },
				);
				return;
			}

			const slot = parseGroupSlotId(overId);
			if (slot) {
				const { groupId, mode } = slot;
				const invalid = isInvalidTarget(parentMap, draggedIds, groupId);
				cancelAutoExpand();
				setDragTarget(invalid ? null : { anchorId: overId, parentId: groupId, mode });
				return;
			}

			if (isInvalidTarget(parentMap, draggedIds, overId)) {
				setDragTarget(null);
				cancelAutoExpand();
				return;
			}

			const rect = over?.rect;
			if (!rect) return;

			// Top strip `before`, middle `into`, bottom strip `after` — the same reading on every row. The one
			// exception is an open container: its row ends right above its own children, so an `after` line there
			// would be drawn between the row and its content while meaning "after the whole subtree". That strip
			// reads as `into` instead, which draws nothing there. Dropping after the subtree stays reachable from
			// the top strip of the row that follows it.
			const hasChildren = (childrenMap[overId]?.length ?? 0) > 0;
			const isOpenContainer = hasChildren && expanded.has(overId);
			const pointerMode = getDropMode(pointerY, rect);
			const mode = pointerMode === DropMode.After && isOpenContainer ? DropMode.Into : pointerMode;

			const target =
				mode === DropMode.After
					? resolveAfterDropTarget({
							overId,
							pointerX,
							rectLeft: rect.left,
							parentMap,
							childrenMap,
							isAllowed: (candidate) => isAllowedDrop(state, candidate),
						})
					: {
							anchorId: overId,
							parentId: mode === DropMode.Into ? null : (parentMap[overId] ?? null),
							mode,
						};

			setDragTarget(target);

			if (mode === DropMode.Into && hasChildren && !isOpenContainer) scheduleAutoExpand(overId);
			else cancelAutoExpand();
		},
		[containerRef, setDragTarget, cancelAutoExpand, scheduleAutoExpand, startAutoScroll, trackPointer],
	);

	const onDragEnd = useCallback(() => {
		const { dragTarget, onDrop, childrenMap: currentChildren, draggedIds } = navigationTreeStore.getState();
		if (dragTarget && onDrop) {
			const { anchorId, mode } = dragTarget;

			if (mode === DropMode.LastRoot) {
				const slot = parseGroupSlotId(anchorId);
				if (slot) void onDrop(draggedIds, slot.groupId, DropMode.After);
			} else if (isGroupSlotMode(mode)) {
				const groupId = groupIdFromSlotMode(anchorId, mode);
				const lastChild = (currentChildren[groupId] ?? []).filter((id) => !draggedIds.includes(id)).at(-1);

				if (mode === DropMode.LastChild && lastChild) void onDrop(draggedIds, lastChild, DropMode.After);
				else void onDrop(draggedIds, groupId, DropMode.Into);
			} else {
				void onDrop(draggedIds, anchorId, mode);
			}
		}
		finishDrag();
	}, [finishDrag]);

	return { sensors, onDragStart, onDragMove, onDragEnd, onDragCancel };
};
