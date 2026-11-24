import { useDraggable, useDroppable } from "@dnd-kit/core";
import { useCallback } from "react";

interface HomeItemDragOptions {
	isMergeTarget?: boolean;
	disabled?: boolean;
}

/**
 * A draggable grid item. Catalogs and folders are droppables too, but only as merge targets: where an item goes is
 * decided by `planDrop`, not by what lies under it.
 */
export const useHomeItemDrag = (id: string, { isMergeTarget = false, disabled = false }: HomeItemDragOptions = {}) => {
	const { attributes, listeners, setNodeRef: setDragNode, isDragging } = useDraggable({ id, disabled });
	const { setNodeRef: setDropNode } = useDroppable({ id, disabled: !isMergeTarget });
	const setNodeRef = useCallback(
		(node: HTMLElement | null) => {
			setDragNode(node);
			setDropNode(node);
		},
		[setDragNode, setDropNode],
	);
	return { attributes, listeners, setNodeRef, isDragging };
};
