import type { ChildrenMap, ParentMap } from "../store/navigationTreeStore";
import { EMPTY_ID_SET, withId } from "./ids";
import { ancestorsOf, treeOrder } from "./treeWalk";

export const toggleSelection = (selected: ReadonlySet<string>, openId: string, id: string): ReadonlySet<string> => {
	if (selected.size === 0) return id === openId ? EMPTY_ID_SET : new Set([openId, id]);
	return withId(selected, id, !selected.has(id));
};

export const rangeSelection = (visibleIds: string[], anchorId: string, id: string): ReadonlySet<string> => {
	const from = visibleIds.indexOf(anchorId);
	const to = visibleIds.indexOf(id);
	if (from < 0 || to < 0) return new Set([id]);
	return new Set(visibleIds.slice(Math.min(from, to), Math.max(from, to) + 1));
};

export const orderByTree = (ids: ReadonlySet<string>, rootIds: string[], childrenMap: ChildrenMap): string[] =>
	treeOrder(rootIds, childrenMap).filter((id) => ids.has(id));

export const pruneToTopmost = (orderedIds: string[], parentMap: ParentMap): string[] => {
	const present = new Set(orderedIds);
	return orderedIds.filter((id) => !ancestorsOf(id, parentMap).some((ancestor) => present.has(ancestor)));
};
