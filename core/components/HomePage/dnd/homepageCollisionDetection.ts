import { type CollisionDetection, closestCenter, closestCorners } from "@dnd-kit/core";
import { GROUP_ID_PREFIX, isCardKind, itemKind } from "./ids";

/**
 * dnd-kit only decides where a section goes and which catalog or folder a dragged catalog could merge into. Items
 * themselves are placed by `planDrop`, so a dragged folder or widget has no target here.
 */
export const homepageCollisionDetection: CollisionDetection = (args) => {
	const activeId = String(args.active.id);
	if (activeId.startsWith(GROUP_ID_PREFIX)) {
		const groups = args.droppableContainers.filter((c) => String(c.id).startsWith(GROUP_ID_PREFIX));
		return closestCorners({ ...args, droppableContainers: groups });
	}
	if (itemKind(activeId) !== "card") return [];
	const cards = args.droppableContainers.filter((c) => isCardKind(itemKind(String(c.id))));
	return closestCenter({ ...args, droppableContainers: cards });
};
