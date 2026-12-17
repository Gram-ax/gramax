import { useCallback, useMemo, useState } from "react";
import { INSERTION_BUTTON_SIZE } from "../utils/constants";
import { depthFromMouseX, iconLeft } from "../utils/sidebarInsertionLineUtils";

export type InsertionItem = {
	depth: number;
	isHidden: boolean;
	isPlaceholder: boolean;
	iconLeft: number;
	isActive: boolean;
	connectorLeft: number | null;
};

type Options = {
	minDepth: number;
	maxDepth: number;
	levelOffset: number;
	isHovered?: boolean;
	onParentHover?: (depth: number | null) => void;
};

export function useInsertionLine({ minDepth, maxDepth, levelOffset, isHovered, onParentHover }: Options) {
	const [hoverDepth, setHoverDepth] = useState<number | null>(null);
	const [isOverTail, setIsOverTail] = useState(false);
	const overhang = isHovered ? Math.max(0, -iconLeft(minDepth, levelOffset)) : 0;

	const handleMouseMove = useCallback(
		(e: React.MouseEvent<HTMLDivElement>) => {
			const rect = e.currentTarget.getBoundingClientRect();
			const offsetX = e.clientX - rect.left - overhang;
			const depth = depthFromMouseX(offsetX, maxDepth, minDepth, levelOffset);
			const maxIconRightEdge = iconLeft(maxDepth, levelOffset) + INSERTION_BUTTON_SIZE;
			const overTail = offsetX > maxIconRightEdge;
			setHoverDepth(depth);
			setIsOverTail(overTail);
			onParentHover?.(overTail ? null : depth);
		},
		[maxDepth, minDepth, levelOffset, onParentHover, overhang],
	);

	const handleMouseLeave = useCallback(() => {
		setHoverDepth(null);
		setIsOverTail(false);
		onParentHover?.(null);
	}, [onParentHover]);

	const activeDepth = hoverDepth ?? maxDepth;

	const items: InsertionItem[] = useMemo(
		() =>
			Array.from({ length: maxDepth - minDepth + 1 }, (_, i) => {
				const depth = minDepth + i;
				const prevLeft = i > 0 ? iconLeft(minDepth + i - 1, levelOffset) : null;
				return {
					depth,
					isHidden: hoverDepth === null || depth > hoverDepth,
					isPlaceholder: depth < activeDepth,
					isActive: hoverDepth !== null && depth === hoverDepth && !isOverTail,
					iconLeft: iconLeft(depth, levelOffset),
					connectorLeft: prevLeft !== null ? prevLeft + INSERTION_BUTTON_SIZE : null,
				};
			}),
		[hoverDepth, maxDepth, minDepth, levelOffset, isOverTail, activeDepth],
	);

	const tailLeft = iconLeft(activeDepth, levelOffset) + INSERTION_BUTTON_SIZE;

	const isTailSolid = hoverDepth !== null && !isOverTail;
	const clickableDepth = hoverDepth !== null && !isOverTail ? hoverDepth : null;

	// The line catches the pointer over its «+» column and on to a quarter of the row, so the «+» is easy to call up
	// (product, 30.11: 20–30% of the title); the rest lies over the rows and leaves them their hover.
	const columnWidth = iconLeft(maxDepth, levelOffset) - iconLeft(minDepth, levelOffset) + INSERTION_BUTTON_SIZE;
	const hitbox = {
		left: overhang + iconLeft(minDepth, levelOffset),
		width: `max(${columnWidth}px, 25%)`,
	};

	return { items, tailLeft, isTailSolid, clickableDepth, overhang, hitbox, handleMouseMove, handleMouseLeave };
}
