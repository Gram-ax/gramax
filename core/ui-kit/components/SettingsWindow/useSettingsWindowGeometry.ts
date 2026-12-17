import { clampPosition } from "@ui-kit/FloatingPanel/utils/clampPosition";
import { getResizedPanelPosition } from "@ui-kit/FloatingPanel/utils/getResizedPanelPosition";
import type { NumberSize, ResizeDirection } from "re-resizable";
import { type MouseEvent, type PointerEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
	fitSettingsWindowSize,
	getSettingsWindowOpeningGeometry,
	SETTINGS_WINDOW_SIZES,
	type SettingsWindowGeometry,
	type SettingsWindowSize,
} from "./settingsWindowGeometry";
import { useSettingsWindowGeometryStore } from "./useSettingsWindowGeometryStore";

export const WINDOW_DRAG_HANDLE_ATTRIBUTE = "data-window-drag-handle";
export const WINDOW_DRAG_HANDLE_CLASS = "cursor-grab select-none active:cursor-grabbing";

const getViewport = () => ({ width: window.innerWidth, height: window.innerHeight });

const isDragHandle = (target: Element) =>
	Boolean(target.closest(`[${WINDOW_DRAG_HANDLE_ATTRIBUTE}]`)) &&
	!target.closest("button, a, input, textarea, select");

const getOpeningGeometry = (windowSize: SettingsWindowSize) =>
	getSettingsWindowOpeningGeometry(
		useSettingsWindowGeometryStore.getState().geometries[windowSize] ?? {},
		getViewport(),
		SETTINGS_WINDOW_SIZES[windowSize],
	);

/** Where the window is and how big: it opens as it was left, in every settings window of its size alike. */
export const useSettingsWindowGeometry = (open: boolean, windowSize: SettingsWindowSize) => {
	const setStoredGeometry = useSettingsWindowGeometryStore((state) => state.setGeometry);
	const forgetGeometry = useSettingsWindowGeometryStore((state) => state.forgetGeometry);
	const storeGeometry = useCallback(
		(geometry: SettingsWindowGeometry) => setStoredGeometry(windowSize, geometry),
		[setStoredGeometry, windowSize],
	);
	const [{ size, position }, setGeometry] = useState(() => getOpeningGeometry(windowSize));
	const resizeStartRef = useRef({ size, position });

	useLayoutEffect(() => {
		if (open) setGeometry(getOpeningGeometry(windowSize));
	}, [open, windowSize]);

	useEffect(() => {
		let frame = 0;
		const fitIntoViewport = () => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() =>
				setGeometry((current) => {
					const fitted = fitSettingsWindowSize(current.size, getViewport());
					return { size: fitted, position: clampPosition(current.position, fitted) };
				}),
			);
		};
		window.addEventListener("resize", fitIntoViewport);
		return () => {
			cancelAnimationFrame(frame);
			window.removeEventListener("resize", fitIntoViewport);
		};
	}, []);

	const handleResizeStart = useCallback(() => {
		resizeStartRef.current = { size, position };
	}, [size, position]);

	const getResized = useCallback((direction: ResizeDirection, delta: NumberSize) => {
		const start = resizeStartRef.current;
		return {
			size: { width: start.size.width + delta.width, height: start.size.height + delta.height },
			position:
				getResizedPanelPosition({ start: start.position, direction, delta, panelSize: start.size }) ??
				start.position,
		};
	}, []);

	const handleResize = useCallback(
		(_event: unknown, direction: ResizeDirection, _element: unknown, delta: NumberSize) =>
			setGeometry(getResized(direction, delta)),
		[getResized],
	);

	const handleResizeStop = useCallback(
		(_event: unknown, direction: ResizeDirection, _element: unknown, delta: NumberSize) => {
			const resized = getResized(direction, delta);
			setGeometry(resized);
			storeGeometry(resized);
		},
		[getResized, storeGeometry],
	);

	const startDragging = useCallback(
		(event: PointerEvent) => {
			if (event.button !== 0 || !isDragHandle(event.target as Element)) return;
			event.preventDefault();

			const { clientX: startX, clientY: startY } = event;
			let latest = position;
			let frame = 0;

			const move = ({ clientX, clientY }: globalThis.PointerEvent) => {
				latest = clampPosition({ x: position.x + clientX - startX, y: position.y + clientY - startY }, size);
				cancelAnimationFrame(frame);
				frame = requestAnimationFrame(() => setGeometry({ size, position: latest }));
			};
			const stop = () => {
				cancelAnimationFrame(frame);
				if (latest !== position) {
					setGeometry({ size, position: latest });
					storeGeometry({ size, position: latest });
				}
				window.removeEventListener("pointermove", move);
				window.removeEventListener("pointerup", stop);
				window.removeEventListener("pointercancel", stop);
			};
			window.addEventListener("pointermove", move);
			window.addEventListener("pointerup", stop);
			window.addEventListener("pointercancel", stop);
		},
		[size, position, storeGeometry],
	);

	const resetOnDoubleClick = useCallback(
		(event: MouseEvent) => {
			if (!isDragHandle(event.target as Element)) return;
			forgetGeometry(windowSize);
			setGeometry(getOpeningGeometry(windowSize));
		},
		[forgetGeometry, windowSize],
	);

	return { size, position, handleResizeStart, handleResize, handleResizeStop, startDragging, resetOnDoubleClick };
};
