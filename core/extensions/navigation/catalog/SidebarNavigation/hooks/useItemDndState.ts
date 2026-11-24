import { isReadOnlyGroup, useNavigationTreeStore } from "../store/navigationTreeStore";
import { DropMode } from "../utils/dropMode";

export function useItemDndState(id: string) {
	const {
		isDragging,
		isInsertionTarget,
		isDragTarget,
		dropMode,
		dropDepthDelta,
		isDragLocked,
		isUndraggable,
		showsDragLine,
		isDragAnchor,
	} = useNavigationTreeStore((s) => {
		const isLineAnchor = (s.dragTarget?.lineAnchorId ?? s.dragTarget?.anchorId) === id;
		return {
			isDragging: s.draggedIds.includes(id),
			isInsertionTarget: s.hoveredParentId === id,
			isDragTarget:
				(s.dragTarget?.anchorId === id &&
					(s.dragTarget.mode === DropMode.Into || s.dragTarget.mode === DropMode.FirstChild)) ||
				s.dragTarget?.parentId === id,
			dropMode: isLineAnchor && s.dragTarget.mode,
			dropDepthDelta: isLineAnchor ? (s.dragTarget.lineDepthDelta ?? 0) : 0,
			isDragLocked: s.isDragLocked,
			isUndraggable: isReadOnlyGroup(s, id),
			showsDragLine: s.dragLineIds.has(id),
			isDragAnchor: s.dragTarget?.mode === DropMode.After && s.dragTarget.anchorId === id,
		};
	});

	return {
		isDragging,
		isInsertionTarget,
		isDragTarget,
		dropMode,
		dropDepthDelta,
		showsDragLine,
		isDragAnchor,
		isDragLocked,
		isUndraggable,
	};
}

export type DragLineState = Pick<ReturnType<typeof useItemDndState>, "showsDragLine" | "isDragAnchor">;
