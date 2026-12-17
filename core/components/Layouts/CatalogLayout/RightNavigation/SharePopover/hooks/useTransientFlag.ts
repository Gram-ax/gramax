import { useCallback, useEffect, useRef, useState } from "react";

export const useTransientFlag = (durationMs: number) => {
	const [isOn, setIsOn] = useState(false);
	const timer = useRef<ReturnType<typeof setTimeout>>();
	const reset = useCallback(() => {
		clearTimeout(timer.current);
		setIsOn(false);
	}, []);
	useEffect(() => () => clearTimeout(timer.current), []);
	const show = useCallback(() => {
		setIsOn(true);
		clearTimeout(timer.current);
		timer.current = setTimeout(() => setIsOn(false), durationMs);
	}, [durationMs]);
	return [isOn, show, reset] as const;
};
