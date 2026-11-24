import { type RefObject, type SyntheticEvent, useCallback, useEffect, useRef, useState } from "react";
import { selectHomeSections, useHomepageLayoutStore } from "../store/homepageLayoutStore";
import { gridPlacements } from "../utils/gridSize";
import type { HomeItem, HomeWidget } from "../utils/homeLayoutTypes";
import { type HomeItemSize, MAX_WIDGET_H, snapSize } from "../utils/widgetSizes";
import { type GridMetrics, readGridMetrics } from "./gridMetrics";

const MIN_ROOM = 8;
const SETTLE_MS = 140;
const RAISED_Z_INDEX = "5";

interface UseWidgetResizeOptions {
	widget: HomeWidget;
	nodeRef: RefObject<HTMLElement>;
	isDrawn: (item: HomeItem) => boolean;
}

export interface ResizePreview {
	size: HomeItemSize;
}

const boxOf = ({ colWidth, rowHeight, gap }: GridMetrics, [w, h]: HomeItemSize) => ({
	width: w * colWidth + (w - 1) * gap,
	height: h * rowHeight + (h - 1) * gap,
});

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

const writeBox = (node: HTMLElement, width: number, height: number) => {
	node.style.width = `${width}px`;
	node.style.height = `${height}px`;
};

const clearBox = (node: HTMLElement) => {
	node.style.width = "";
	node.style.height = "";
	node.style.transition = "";
	node.style.zIndex = "";
};

/** A widget at the grid's right edge cannot be pulled further right: the room to the window's edge is shared among the columns left to gain. */
const growPitch = (colPitch: number, columnsToGain: number, room: number) =>
	columnsToGain > 0 ? Math.min(colPitch, Math.max(room, MIN_ROOM) / columnsToGain) : colPitch;

const columnOf = (widgetId: string, cols: number, isDrawn: (item: HomeItem) => boolean) => {
	for (const section of selectHomeSections(useHomepageLayoutStore.getState())) {
		const drawn = section.items.filter(isDrawn);
		const index = drawn.findIndex((item) => item.type === "widget" && item.id === widgetId);
		if (index !== -1) return gridPlacements(drawn, cols)[index].col;
	}
	return 1;
};

const clientPoint = (event: SyntheticEvent) => {
	const pointer =
		"touches" in event
			? ((event as unknown as TouchEvent).touches[0] ?? (event as unknown as TouchEvent).changedTouches[0])
			: (event as unknown as MouseEvent);
	return pointer ? { x: pointer.clientX, y: pointer.clientY } : null;
};

export const useWidgetResize = ({ widget, nodeRef, isDrawn }: UseWidgetResizeOptions) => {
	const beginWidgetResize = useHomepageLayoutStore((state) => state.beginWidgetResize);
	const resizeWidgetLive = useHomepageLayoutStore((state) => state.resizeWidgetLive);
	const endWidgetResize = useHomepageLayoutStore((state) => state.endWidgetResize);
	const [preview, setPreview] = useState<ResizePreview | null>(null);
	const [handleVersion, setHandleVersion] = useState(0);
	const sessionRef = useRef<{ move: (event: SyntheticEvent) => void; stop: (event?: SyntheticEvent) => void } | null>(
		null,
	);
	const widgetRef = useRef(widget);
	const cleanupRef = useRef<(() => void) | null>(null);
	widgetRef.current = widget;

	useEffect(() => () => cleanupRef.current?.(), []);

	const onResizeStart = useCallback(
		(event: SyntheticEvent) => {
			const node = nodeRef.current;
			const grid = node?.closest<HTMLElement>(".group-content");
			const point = clientPoint(event);
			if (!node || !grid || !point) return;
			cleanupRef.current?.();
			cleanupRef.current = null;
			event.stopPropagation();

			const start = widgetRef.current;
			const metrics = readGridMetrics(grid);
			const { cols, colWidth, rowHeight, gap } = metrics;
			const startW = Math.min(start.w, cols);
			const startX = point.x;
			const startY = point.y;
			const colPitch = colWidth + gap;
			const rowPitch = rowHeight + gap;
			const rightPitch = growPitch(colPitch, cols - startW, window.innerWidth - startX);
			let col = columnOf(start.id, cols, isDrawn);
			let pointer = { x: startX, y: startY };
			let snapped: HomeItemSize = [startW, start.h];
			let frame = 0;
			let settleTimer = 0;
			node.style.zIndex = RAISED_Z_INDEX;
			beginWidgetResize();
			setPreview({ size: snapped });

			const apply = () => {
				frame = 0;
				const dx = pointer.x - startX;
				const wantW = startW + dx / (dx > 0 ? rightPitch : colPitch);
				const wantH = start.h + (pointer.y - startY) / rowPitch;
				const next = snapSize(wantW, wantH, cols);
				if (next[0] !== snapped[0] || next[1] !== snapped[1]) {
					snapped = next;
					setPreview({ size: next });
					// on a narrow grid a wide widget keeps its width unless it is made narrower
					resizeWidgetLive(start.id, [next[0] === startW ? start.w : next[0], next[1]], cols, isDrawn);
					col = columnOf(start.id, cols, isDrawn);
				}
				writeBox(
					node,
					clamp(wantW * colPitch - gap, colWidth, (cols - col + 1) * colPitch - gap),
					clamp(wantH * rowPitch - gap, rowHeight, boxOf(metrics, [1, MAX_WIDGET_H]).height),
				);
			};

			const onMove = (moveEvent: SyntheticEvent) => {
				const point = clientPoint(moveEvent);
				if (!point) return;
				pointer = point;
				if (!frame) frame = requestAnimationFrame(apply);
			};

			const release = () => {
				cancelAnimationFrame(frame);
				endWidgetResize();
			};

			function stop(event?: SyntheticEvent) {
				const point = event && clientPoint(event);
				if (point) {
					pointer = point;
					cancelAnimationFrame(frame);
					apply();
				}
				sessionRef.current = null;
				release();
				const box = boxOf(metrics, snapped);
				node.style.transition = `width ${SETTLE_MS}ms ease-out, height ${SETTLE_MS}ms ease-out`;
				writeBox(node, box.width, box.height);
				setPreview(null);
				settleTimer = window.setTimeout(() => {
					cleanupRef.current = null;
					clearBox(node);
				}, SETTLE_MS);
				cleanupRef.current = () => {
					window.clearTimeout(settleTimer);
					clearBox(node);
				};
			}

			sessionRef.current = { move: onMove, stop };
			cleanupRef.current = () => {
				sessionRef.current = null;
				release();
				clearBox(node);
			};
		},
		[beginWidgetResize, endWidgetResize, isDrawn, nodeRef, resizeWidgetLive],
	);

	const onResize = useCallback((event: SyntheticEvent) => sessionRef.current?.move(event), []);
	const onResizeStop = useCallback((event: SyntheticEvent) => sessionRef.current?.stop(event), []);
	const cancelResize = useCallback(() => {
		if (!sessionRef.current) return;
		sessionRef.current.stop();
		// Remount only the handle so the library releases its document listeners too.
		setHandleVersion((version) => version + 1);
	}, []);
	return { preview, handleVersion, onResizeStart, onResize, onResizeStop, cancelResize };
};
