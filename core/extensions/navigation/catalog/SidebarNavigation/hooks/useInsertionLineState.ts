import { useCallback, useMemo } from "react";
import { isUnnestableArticle, type ParentMap, useNavigationTreeStore } from "../store/navigationTreeStore";
import { ancestorsOf } from "../utils/treeWalk";
import { useCreateArticle } from "./useCreateArticle";

const ancestorAtDepth = (id: string, level: number, depth: number, parentMap: ParentMap): string => {
	const chain = [id, ...ancestorsOf(id, parentMap)];
	return chain[Math.min(Math.max(level - depth, 0), chain.length - 1)];
};

export function useInsertionLineState(id: string, level: number, isFolder: boolean, open: boolean) {
	const { childrenMap, parentMap, setHover, isAnchor, noRootArticles, isUnnestable } = useNavigationTreeStore(
		(s) => ({
			childrenMap: s.childrenMap,
			parentMap: s.parentMap,
			setHover: s.setHover,
			isAnchor: s.hoveredAnchorId === id,
			noRootArticles: s.catalogBehavior.noRootArticles,
			isUnnestable: isUnnestableArticle(s, id),
		}),
	);

	const showsLine = useNavigationTreeStore((s) => {
		const { hoveredParentId, hoveredAnchorId, childrenMap: cm } = s;
		if (!hoveredParentId || !hoveredAnchorId) return false;
		const siblings = cm[hoveredParentId] ?? [];
		const myIndex = siblings.indexOf(id);
		if (myIndex < 0) return false;
		const anchorIndex = siblings.indexOf(hoveredAnchorId);
		return anchorIndex >= 0 && myIndex <= anchorIndex;
	});

	const isOpenFolder = isFolder && open;

	const { minDepth, maxDepth, getParentId } = useMemo(() => {
		let minDepth = 1;
		let maxDepth: number;
		let getParentId: (targetDepth: number) => string | null;
		if (isOpenFolder) {
			minDepth = level + 1;
			maxDepth = level + 1;
			getParentId = () => id;
		} else {
			let curId = id;
			let curLevel = level;
			while (curLevel > 1) {
				const pid = parentMap[curId];
				if (!pid) break;
				const siblings = childrenMap[pid] ?? [];
				if (siblings.at(-1) !== curId) {
					minDepth = curLevel;
					break;
				}
				curId = pid;
				curLevel--;
			}
			maxDepth = level + 1;
			getParentId = (targetDepth) =>
				targetDepth > level ? id : (parentMap[ancestorAtDepth(id, level, targetDepth, parentMap)] ?? null);
		}

		if (noRootArticles) minDepth = Math.max(minDepth, 2);
		if (isUnnestable) maxDepth = level;
		return { minDepth, maxDepth, getParentId };
	}, [isOpenFolder, level, id, parentMap, childrenMap?.[id], noRootArticles, isUnnestable]);

	const handleParentHover = useCallback(
		(depth: number | null) => {
			if (depth === null) setHover(null, null);
			else setHover(getParentId(depth), getParentId(depth + 1));
		},
		[setHover, getParentId],
	);

	const createArticle = useCreateArticle();

	const getAfterId = useCallback(
		(targetDepth: number): string | undefined => {
			if (isOpenFolder) return undefined;
			return ancestorAtDepth(id, level, targetDepth, parentMap);
		},
		[id, level, isOpenFolder, parentMap],
	);

	const handleAdd = useCallback(
		(targetDepth: number) => createArticle(getParentId(targetDepth) ?? undefined, getAfterId(targetDepth)),
		[createArticle, getParentId, getAfterId],
	);

	return { minDepth, maxDepth, handleAdd, handleParentHover, showsLine, isAnchor };
}
