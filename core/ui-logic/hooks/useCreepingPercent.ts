import { useEffect, useRef, useState } from "react";

const CREEP_INTERVAL_MS = 250;
const CREEP_SHARE = 0.03;
const STAGE_ENDS = [10, 90, 95, 99];

const FINISH_INTERVAL_MS = 50;
const FINISH_MS_PER_PERCENT = 25;
const FINISH_MIN_DURATION_MS = 300;
const FINISH_MAX_DURATION_MS = 1500;
const FINISH_EPSILON = 1e-6;

export type CreepMode = "creep" | "hold" | "exact" | "finish";

const stageEndOf = (percent: number): number => STAGE_ENDS.find((end) => end > percent) ?? percent;

/**
 * The percent shown while an operation runs: between two events it creeps towards the end of the stage it is
 * in, slower the closer it gets, and it never goes back. `hold` freezes it, `exact` follows the target, and
 * `finish` steps smoothly to the target over a duration proportional to the remaining distance.
 */
export const useCreepingPercent = (target: number, mode: CreepMode): number => {
	const [shown, setShown] = useState(target);
	const shownRef = useRef(shown);
	shownRef.current = shown;

	useEffect(() => {
		if (mode === "finish") return;
		setShown((current) => (mode === "exact" ? target : Math.max(current, target)));
	}, [target, mode]);

	useEffect(() => {
		if (mode !== "creep") return;

		const timer = setInterval(() => {
			setShown((current) => {
				const from = Math.max(current, target);
				return from + (stageEndOf(from) - from) * CREEP_SHARE;
			});
		}, CREEP_INTERVAL_MS);

		return () => clearInterval(timer);
	}, [target, mode]);

	useEffect(() => {
		if (mode !== "finish") return;

		const remaining = target - shownRef.current;
		if (remaining <= 0) {
			setShown(target);
			return;
		}

		const durationMs = Math.min(
			FINISH_MAX_DURATION_MS,
			Math.max(FINISH_MIN_DURATION_MS, remaining * FINISH_MS_PER_PERCENT),
		);
		const step = (remaining / durationMs) * FINISH_INTERVAL_MS;

		const timer = setInterval(() => {
			setShown((current) => {
				const next = current + step;
				if (next >= target - FINISH_EPSILON) {
					clearInterval(timer);
					return target;
				}
				return next;
			});
		}, FINISH_INTERVAL_MS);

		return () => clearInterval(timer);
	}, [target, mode]);

	return shown;
};
