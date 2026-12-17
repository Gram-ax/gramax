import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useFloatingPanelStore } from "../../store/useFloatingPanelStore";
import type { PanelId } from "../../types/FloatingPanelTypes";
import { resolveHiddenHeaderActions } from "../../utils/resolveHiddenHeaderActions";
import { titleFirstWordWidth } from "../../utils/titleFirstWordWidth";

interface HeaderOverflow {
	hiddenCount: number;
	animated: boolean;
}

const NOTHING_HIDDEN: HeaderOverflow = { hiddenCount: 0, animated: false };
const NO_WIDTHS: number[] = [];

export const useHeaderOverflow = (id: PanelId) => {
	const titleBox = useFloatingPanelStore((state) => state.slots[id]?.title);
	const [overflow, setOverflow] = useState(NOTHING_HIDDEN);
	const overflowRef = useRef(NOTHING_HIDDEN);
	const actionWidthsRef = useRef(NO_WIDTHS);

	const setActionWidths = useCallback((widths: number[]) => {
		actionWidthsRef.current = widths;
	}, []);

	useLayoutEffect(() => {
		if (!titleBox) return;

		let resolvedFor: number[] | null = null;
		const observer = new ResizeObserver(([entry]) => {
			const actionWidths = actionWidthsRef.current;
			const hiddenCount = resolveHiddenHeaderActions({
				titleWidth: entry.contentRect.width,
				titleMinWidth: titleFirstWordWidth(titleBox.firstElementChild),
				actionWidths,
				hiddenCount: overflowRef.current.hiddenCount,
			});
			// a new set of actions swaps at once, only a resize of the same set animates
			const animated = resolvedFor === actionWidths;
			resolvedFor = actionWidths;
			if (hiddenCount === overflowRef.current.hiddenCount) return;

			overflowRef.current = { hiddenCount, animated };
			setOverflow(overflowRef.current);
		});
		observer.observe(titleBox);

		return () => {
			observer.disconnect();
			overflowRef.current = NOTHING_HIDDEN;
			setOverflow(NOTHING_HIDDEN);
		};
	}, [titleBox]);

	return { ...overflow, setActionWidths };
};
