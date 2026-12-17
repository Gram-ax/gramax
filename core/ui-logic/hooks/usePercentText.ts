import { animate, type MotionValue, type Transition, useMotionValue, useTransform } from "motion/react";
import { useEffect } from "react";

/** A retargeted spring keeps its speed, so the fill never stops and restarts between two reports. */
export const PROGRESS_SPRING: Transition = { type: "spring", bounce: 0, visualDuration: 0.6 };

/** The percent as text, counted towards its target the way the fill moves, instead of jumping to it. */
export const usePercentText = (percent: number, isAnimated: boolean): MotionValue<string> => {
	const value = useMotionValue(percent);

	useEffect(() => {
		if (!isAnimated) {
			value.jump(percent);
			return;
		}
		const animation = animate(value, percent, PROGRESS_SPRING);
		return () => animation.stop();
	}, [value, percent, isAnimated]);

	return useTransform(() => `${Math.round(value.get())}%`);
};
