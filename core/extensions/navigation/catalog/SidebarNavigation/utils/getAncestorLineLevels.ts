import type { NavigationTreeStore } from "../store/navigationTreeStore";
import { ancestorsOf } from "./treeWalk";

export const getAncestorLineLevels = (id: string, level: number, state: NavigationTreeStore): number[] => {
	const { parentMap, childrenMap, hoveredParentId, hoveredAnchorId, dragLineIds } = state;
	const siblings = hoveredParentId ? childrenMap[hoveredParentId] : undefined;
	const anchorIndex = siblings?.indexOf(hoveredAnchorId) ?? -1;
	const levels: number[] = [];
	ancestorsOf(id, parentMap)
		.slice(0, Math.max(level - 2, 0))
		.forEach((ancestor, index) => {
			const siblingIndex = siblings?.indexOf(ancestor) ?? -1;
			if (dragLineIds.has(ancestor) || (siblingIndex >= 0 && siblingIndex <= anchorIndex))
				levels.push(level - 1 - index);
		});
	return levels;
};
