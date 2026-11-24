import type { ChildrenMap, ParentMap } from "../store/navigationTreeStore";
import { flattenNavigationRows } from "./flattenNavigationRows";

const ALL_OPEN = { has: () => true };

export const ancestorsOf = (id: string, parentMap: ParentMap): string[] => {
	const ancestors: string[] = [];
	for (let parentId = parentMap[id]; parentId; parentId = parentMap[parentId]) ancestors.push(parentId);
	return ancestors;
};

export const treeOrder = (rootIds: string[], childrenMap: ChildrenMap): string[] =>
	flattenNavigationRows(rootIds, childrenMap, ALL_OPEN).map((row) => row.id);

export const isInvalidTarget = (parentMap: ParentMap, draggedIds: string[], nodeId: string): boolean =>
	[nodeId, ...ancestorsOf(nodeId, parentMap)].some((id) => draggedIds.includes(id));
