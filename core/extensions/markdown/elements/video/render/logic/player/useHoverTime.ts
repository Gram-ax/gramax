import { timeAtPointer } from "@ext/markdown/elements/video/render/logic/player/playerTime";
import { type PointerEvent, useEffect, useRef, useState } from "react";

const useHoverTime = (duration: number) => {
	const [time, setTime] = useState<number | null>(null);
	const frame = useRef(0);
	const pointer = useRef<{ element: HTMLElement; clientX: number } | null>(null);

	useEffect(() => () => cancelAnimationFrame(frame.current), []);

	const measure = () => {
		frame.current = 0;
		if (!pointer.current) return;
		const box = pointer.current.element.getBoundingClientRect();
		setTime(timeAtPointer(pointer.current.clientX, box, duration));
	};

	return {
		time,
		onPointerMove: (event: PointerEvent<HTMLElement>) => {
			pointer.current = { element: event.currentTarget, clientX: event.clientX };
			if (!frame.current) frame.current = requestAnimationFrame(measure);
		},
		onPointerLeave: () => {
			cancelAnimationFrame(frame.current);
			frame.current = 0;
			pointer.current = null;
			setTime(null);
		},
	};
};

export default useHoverTime;
