import type { Transition } from "motion/react";
import { useEffect, useRef } from "react";
import type { PublishActionView } from "./PublishActionContent";

const AT_ONCE: Transition = { duration: 0 };
const BACK_TO_FULL: Transition = { duration: 0.26, ease: "easeOut" };
/** A retargeted spring keeps its speed, so the fill never stops and restarts between two reports. */
export const PROGRESS_SPRING: Transition = { type: "spring", bounce: 0, visualDuration: 0.6 };

const isBarView = (view: PublishActionView): boolean =>
	view === "publishing" || view === "cancelled" || view === "completed";

/** How much of the button the accent fills, and how it gets there: the button is full until a bar is shown, then fills by the percent. */
export const usePublishFill = (view: PublishActionView, percent: number) => {
	const isBar = isBarView(view);
	const wasBar = useRef(isBar);

	useEffect(() => {
		wasBar.current = isBar;
	}, [isBar]);

	const filledPercent = isBar ? percent : 100;
	const transition: Transition = isBar && !wasBar.current ? AT_ONCE : isBar ? PROGRESS_SPRING : BACK_TO_FULL;

	return { filledPercent, isBar, transition };
};
