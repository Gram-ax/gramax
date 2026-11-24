import { useEffect, useState } from "react";

const CREEP_INTERVAL_MS = 250;
const CREEP_SHARE = 0.03;
const STAGE_ENDS = [10, 90, 95, 99];

export type CreepMode = "creep" | "hold" | "exact";

const stageEndOf = (percent: number): number => STAGE_ENDS.find((end) => end > percent) ?? percent;

/**
 * The percent shown while the publish goes: between two events it creeps towards the end of the stage it is
 * in, slower the closer it gets, and it never goes back. `hold` freezes it, `exact` follows the target.
 */
export const useCreepingPercent = (target: number, mode: CreepMode): number => {
	const [shown, setShown] = useState(target);

	useEffect(() => {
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

	return shown;
};
