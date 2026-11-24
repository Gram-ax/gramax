import type { ControlsHold } from "@ext/markdown/elements/video/render/logic/player/VideoPlayerContext";
import { type PointerEvent, useCallback, useEffect, useRef, useState } from "react";

const IDLE_MS = 2000;

const useHolds = () => {
	const [holds, setHolds] = useState<ReadonlySet<ControlsHold>>(() => new Set());
	const hold = useCallback(
		(reason: ControlsHold, held: boolean) =>
			setHolds((current) => {
				if (current.has(reason) === held) return current;
				const next = new Set(current);
				if (held) next.add(reason);
				else next.delete(reason);
				return next;
			}),
		[],
	);
	return { held: holds.size > 0, hold };
};

const useControlsVisibility = (playing: boolean) => {
	const [awake, setAwake] = useState(false);
	const { held, hold } = useHolds();
	const timer = useRef<ReturnType<typeof setTimeout>>(null);
	const frame = useRef(0);

	const wake = useCallback(() => {
		setAwake(true);
		if (timer.current) clearTimeout(timer.current);
		timer.current = setTimeout(() => setAwake(false), IDLE_MS);
	}, []);

	const sleep = useCallback(() => {
		if (timer.current) clearTimeout(timer.current);
		cancelAnimationFrame(frame.current);
		frame.current = 0;
		setAwake(false);
	}, []);

	useEffect(() => sleep, [sleep]);

	const onPointerMove = () => {
		if (frame.current) return;
		frame.current = requestAnimationFrame(() => {
			frame.current = 0;
			wake();
		});
	};

	const onPointerLeave = (event: PointerEvent) => {
		if (event.pointerType === "mouse") sleep();
	};

	return {
		shown: !playing || awake || held,
		hold,
		wake,
		toggle: () => (awake ? sleep() : wake()),
		activity: { onPointerMove, onPointerDown: wake, onFocus: wake, onPointerLeave },
	};
};

export default useControlsVisibility;
