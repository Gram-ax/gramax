import { PROGRESS_SPRING } from "@core-ui/hooks/usePercentText";
import type { Transition } from "motion/react";
import { useEffect, useRef } from "react";

const AT_ONCE: Transition = { duration: 0 };
const BACK_TO_FULL: Transition = { duration: 0.26, ease: "easeOut" };

export type ProgressFill = { filledPercent: number; isBar: boolean; transition: Transition };

/** How much of the button the accent fills, and how it gets there: the button is full until a bar is shown, then fills by the percent. */
export const useProgressFill = (isBar: boolean, percent: number): ProgressFill => {
	const wasBar = useRef(isBar);

	useEffect(() => {
		wasBar.current = isBar;
	}, [isBar]);

	const filledPercent = isBar ? percent : 100;
	const transition: Transition = isBar && !wasBar.current ? AT_ONCE : isBar ? PROGRESS_SPRING : BACK_TO_FULL;

	return { filledPercent, isBar, transition };
};
