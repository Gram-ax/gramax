import type { ChildrenMap, DragTarget, ParentMap } from "../store/navigationTreeStore";
import { SIDEBAR_MENU_SUB_INDENT } from "./constants";
import { DropMode } from "./dropMode";

export const getTrailingAncestorChain = (id: string, parentMap: ParentMap, childrenMap: ChildrenMap): string[] => {
	const chain = [id];
	let curId = id;
	while (true) {
		const parentId = parentMap[curId];
		if (!parentId) break;
		if ((childrenMap[parentId] ?? []).at(-1) !== curId) break;
		chain.push(parentId);
		curId = parentId;
	}
	return chain;
};

export const resolveAfterDropTarget = ({
	overId,
	pointerX,
	rectLeft,
	parentMap,
	childrenMap,
	isAllowed,
}: {
	overId: string;
	pointerX: number | null;
	rectLeft: number | undefined;
	parentMap: ParentMap;
	childrenMap: ChildrenMap;
	isAllowed?: (target: NonNullable<DragTarget>) => boolean;
}): NonNullable<DragTarget> => {
	const baseTarget: NonNullable<DragTarget> = {
		anchorId: overId,
		parentId: parentMap[overId] ?? null,
		mode: DropMode.After,
	};

	if (pointerX === null || typeof rectLeft !== "number" || pointerX >= rectLeft) return baseTarget;

	const chain = getTrailingAncestorChain(overId, parentMap, childrenMap);
	if (chain.length <= 1) return baseTarget;

	const requestedSteps = Math.min(Math.ceil((rectLeft - pointerX) / SIDEBAR_MENU_SUB_INDENT), chain.length - 1);

	for (let step = requestedSteps; step >= 1; step--) {
		const anchorId = chain[step];
		const candidate: NonNullable<DragTarget> = {
			anchorId,
			parentId: parentMap[anchorId] ?? null,
			mode: DropMode.After,
			lineAnchorId: overId,
			lineDepthDelta: step,
		};
		if (!isAllowed || isAllowed(candidate)) return candidate;
	}

	return baseTarget;
};
