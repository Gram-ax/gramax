import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const TICK_MS = 100;

const subscribeVisibility = (onChange: () => void) => {
	document.addEventListener("visibilitychange", onChange);
	return () => document.removeEventListener("visibilitychange", onChange);
};

const useDocumentHidden = () => useSyncExternalStore(subscribeVisibility, () => document.hidden);

export const useUndoCountdown = (durationMs: number, onExpire: () => void) => {
	const [elapsedMs, setElapsedMs] = useState(0);
	const [focused, setFocused] = useState(false);
	const hidden = useDocumentHidden();
	const paused = focused || hidden;
	const onExpireRef = useRef(onExpire);
	onExpireRef.current = onExpire;

	useEffect(() => {
		if (paused) return;
		const intervalId = setInterval(() => setElapsedMs((elapsed) => elapsed + TICK_MS), TICK_MS);
		return () => clearInterval(intervalId);
	}, [paused]);

	const expired = elapsedMs >= durationMs;
	useEffect(() => {
		if (expired) onExpireRef.current();
	}, [expired]);

	return {
		remainingMs: Math.max(0, durationMs - elapsedMs),
		pauseWhileFocused: { onFocus: () => setFocused(true), onBlur: () => setFocused(false) },
	};
};
