import { useDndMonitor } from "@dnd-kit/core";
import { type RefObject, useLayoutEffect, useRef, useState } from "react";
import { useHomepageLayoutStore } from "../store/homepageLayoutStore";

export const REFLOW_MS = 220;
export const REFLOW_EASING = "cubic-bezier(0.2, 0, 0, 1)";
const REFLOW_TIMING: KeyframeAnimationOptions = { duration: REFLOW_MS, easing: REFLOW_EASING };

interface Offset {
	x: number;
	y: number;
}

interface GridFrame {
	slots: WeakMap<Element, Offset>;
	height: number;
}

interface Slide {
	node: Element;
	from: Offset;
}

const shiftOf = (node: Element): Offset => {
	const { transform } = getComputedStyle(node);
	if (transform === "none") return { x: 0, y: 0 };
	const { m41, m42 } = new DOMMatrixReadOnly(transform);
	return { x: m41, y: m42 };
};

const isSameOffset = (a: Offset, b: Offset) => Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;

const slide = (node: Element, { x, y }: Offset) =>
	node.animate(
		[{ transform: `translate3d(${x}px, ${y}px, 0)` }, { transform: "translate3d(0, 0, 0)" }],
		REFLOW_TIMING,
	);

// Rects are captured only during a resize or drag, never on ordinary renders.
export const useGridReflowAnimation = (gridRef: RefObject<HTMLElement | null>, layoutKey: string) => {
	const isResizingWidget = useHomepageLayoutStore((state) => state.widgetResize !== null);
	const [isDragging, setDragging] = useState(false);
	useDndMonitor({
		onDragStart: () => setDragging(true),
		onDragEnd: () => setDragging(false),
		onDragCancel: () => setDragging(false),
	});
	const isReflowing = isResizingWidget || isDragging;
	const previousFrame = useRef<GridFrame | null>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: layoutKey is the trigger, the grid is read through the ref
	useLayoutEffect(() => {
		const grid = gridRef.current;
		if (!grid || (!isReflowing && !previousFrame.current)) {
			previousFrame.current = null;
			return;
		}

		const previous = previousFrame.current;
		const gridRect = grid.getBoundingClientRect();
		const slots = new WeakMap<Element, Offset>();
		const slides: Slide[] = [];
		for (const node of Array.from(grid.children)) {
			const rect = node.getBoundingClientRect();
			const shift = shiftOf(node);
			const slot = { x: rect.left - gridRect.left - shift.x, y: rect.top - gridRect.top - shift.y };
			slots.set(node, slot);
			const before = previous?.slots.get(node);
			if (before && !isSameOffset(before, slot))
				slides.push({ node, from: { x: before.x + shift.x - slot.x, y: before.y + shift.y - slot.y } });
		}
		previousFrame.current = isReflowing ? { slots, height: gridRect.height } : null;

		if (!previous || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		const frame = requestAnimationFrame(() => {
			for (const { node, from } of slides) slide(node, from);
		});
		return () => cancelAnimationFrame(frame);
	}, [isReflowing, layoutKey, gridRef]);
};
