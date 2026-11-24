import { type MouseEvent, useState } from "react";

const TALL_LINE = 200;

export const usePointerAnchor = (height: number) => {
	const [pointerTop, setPointerTop] = useState(0);
	const isTall = height > TALL_LINE;
	return {
		style: isTall ? { top: pointerTop, height: 1 } : { top: 0, height: "100%" },
		pointAt: (event: MouseEvent<HTMLElement>) => {
			if (!isTall) return;
			const box = event.currentTarget.getBoundingClientRect();
			// A keyboard activation carries no pointer at all and reports (0, 0), which on a tall block
			// anchors the popover above the viewport. The middle of the block is where it belongs then.
			const fromPointer = event.detail > 0 || event.clientY > 0;
			setPointerTop(fromPointer ? event.clientY - box.top : box.height / 2);
		},
	};
};
