import { useCallback, useEffect, useRef, useState } from "react";

/** Where a control stands over a selection: the middle of its topmost line, and what the reader selected. */
export interface SelectionSpot<T> {
	top: number;
	left: number;
	range: Range;
	value: T;
}

/** Tells whether a range is one to act on, and what about it: `null` keeps the control away. */
export type ReadSelection<T> = (range: Range) => T | null;

const readSelectionSpot = <T>(read: ReadSelection<T>): SelectionSpot<T> | null => {
	const selection = window.getSelection();
	if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;

	const range = selection.getRangeAt(0);
	const value = read(range);
	if (value === null) return null;

	const rects = Array.from(range.getClientRects());
	const first = rects.reduce(
		(topmost, rect) => (rect.top < topmost.top ? rect : topmost),
		rects[0] ?? range.getBoundingClientRect(),
	);
	if (first.bottom < 0 || first.top > window.innerHeight) return null;
	return { top: first.top, left: first.left + first.width / 2, range: range.cloneRange(), value };
};

const isSameRange = (a: Range, b: Range) =>
	a.compareBoundaryPoints(Range.START_TO_START, b) === 0 && a.compareBoundaryPoints(Range.END_TO_END, b) === 0;

const isSame = <T>(a: SelectionSpot<T> | null, b: SelectionSpot<T> | null) =>
	a === b ||
	(!!a && !!b && a.top === b.top && a.left === b.left && a.value === b.value && isSameRange(a.range, b.range));

const HOLD_MS = 1000;

/** Follows the selection, its scrolling and the window size; `read` must keep its identity between renders. */
export const useSelectionSpot = <T>(read: ReadSelection<T>) => {
	const [spot, setSpot] = useState<SelectionSpot<T> | null>(null);
	const held = useRef(false);
	const releaseTimer = useRef<ReturnType<typeof setTimeout>>();
	const schedule = useRef<() => void>(() => {});

	useEffect(() => {
		let frame = 0;
		const update = () => {
			frame = 0;
			if (held.current) return;
			const next = readSelectionSpot(read);
			setSpot((current) => (isSame(current, next) ? current : next));
		};
		schedule.current = () => {
			if (!frame) frame = requestAnimationFrame(update);
		};

		document.addEventListener("selectionchange", schedule.current);
		window.addEventListener("scroll", schedule.current, true);
		window.addEventListener("resize", schedule.current);
		return () => {
			document.removeEventListener("selectionchange", schedule.current);
			window.removeEventListener("scroll", schedule.current, true);
			window.removeEventListener("resize", schedule.current);
			cancelAnimationFrame(frame);
			clearTimeout(releaseTimer.current);
		};
	}, [read]);

	const release = useCallback(() => {
		clearTimeout(releaseTimer.current);
		held.current = false;
		schedule.current();
	}, []);

	/** A press on the control can take the selection off before the click: the control stays until the click or a second. */
	const hold = useCallback(() => {
		held.current = true;
		clearTimeout(releaseTimer.current);
		releaseTimer.current = setTimeout(release, HOLD_MS);
	}, [release]);

	return { spot, hold, release };
};
