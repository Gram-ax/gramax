import type { DragMoveEvent, DragOverEvent } from "@dnd-kit/core";
import { useMemo, useRef, useState } from "react";
import { isCardKind, itemKind, rawIdOf } from "./ids";
import type { DropIndicator } from "./types";

const MERGE_INSET = 0.3;
const MERGE_EDGE_TOLERANCE = 0.15;

const relCenterInOver = (event: DragOverEvent | DragMoveEvent): { relX: number; relY: number } | null => {
	const overRect = event.over?.rect;
	const activeRect = event.active.rect.current.translated;
	if (!overRect || !activeRect) return null;
	const centerX = activeRect.left + activeRect.width / 2;
	const centerY = activeRect.top + activeRect.height / 2;
	return { relX: (centerX - overRect.left) / overRect.width, relY: (centerY - overRect.top) / overRect.height };
};

type MergeLatch = { targetId: string; axis: "x" | "y"; side: "start" | "end" };
const inBand = (rel: number) => rel >= MERGE_INSET && rel <= 1 - MERGE_INSET;

export const createMergeDetector = () => {
	let latch: MergeLatch | null = null;

	return {
		reset(targetId?: string) {
			if (!targetId || latch?.targetId !== targetId) latch = null;
		},

		isMergeActive(event: DragOverEvent | DragMoveEvent, overId: string): boolean {
			const rel = relCenterInOver(event);
			if (!rel) return true;
			const { relX, relY } = rel;
			if (
				relX < -MERGE_EDGE_TOLERANCE ||
				relX > 1 + MERGE_EDGE_TOLERANCE ||
				relY < -MERGE_EDGE_TOLERANCE ||
				relY > 1 + MERGE_EDGE_TOLERANCE
			)
				return false;

			if (!latch || latch.targetId !== overId) {
				if (!inBand(relX) && !inBand(relY)) return false;
				const axis: "x" | "y" =
					inBand(relY) && !inBand(relX)
						? "x"
						: inBand(relX) && !inBand(relY)
							? "y"
							: Math.abs(relX - 0.5) >= Math.abs(relY - 0.5)
								? "x"
								: "y";
				const coord = axis === "x" ? relX : relY;
				latch = { targetId: overId, axis, side: coord < 0.5 ? "start" : "end" };
			}

			const along = latch.axis === "x" ? relX : relY;
			const perp = latch.axis === "x" ? relY : relX;
			const nearEntrySide = latch.side === "start" ? along <= 1 - MERGE_INSET : along >= MERGE_INSET;
			return inBand(perp) && nearEntrySide;
		},
	};
};

type MergeDetector = ReturnType<typeof createMergeDetector>;

/** The catalog or folder a dragged catalog would merge into: only while its box is in the target's merge band. */
const mergeTargetOf = (event: DragMoveEvent, detector: MergeDetector): DropIndicator => {
	const activeId = String(event.active.id);
	if (itemKind(activeId) !== "card" || !event.over) return null;
	const overId = String(event.over.id);
	detector.reset(overId);
	const overKind = itemKind(overId);
	if (overId === activeId || !isCardKind(overKind) || !detector.isMergeActive(event, overId)) return null;
	return { targetType: overKind, targetId: rawIdOf(overId, overKind) };
};

const isSameTarget = (a: DropIndicator, b: DropIndicator) =>
	a?.targetType === b?.targetType && a?.targetId === b?.targetId;

export const useHomepageMerge = () => {
	const detectorRef = useRef(createMergeDetector());
	const [dropIndicator, setDropIndicator] = useState<DropIndicator>(null);

	const actions = useMemo(
		() => ({
			/** Raises or drops the merge indicator for this drag frame; true while the drop would merge. */
			track(event: DragMoveEvent) {
				const target = mergeTargetOf(event, detectorRef.current);
				setDropIndicator((prev) => (isSameTarget(prev, target) ? prev : target));
				return target !== null;
			},
			reset() {
				detectorRef.current.reset();
				setDropIndicator(null);
			},
		}),
		[],
	);

	return { dropIndicator, ...actions };
};
