import type { DragMoveEvent, DragStartEvent } from "@dnd-kit/core";
import { PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import type { RefObject } from "react";
import { useCallback, useEffect, useRef } from "react";
import { navigationTreeStore, useNavigationTreeStore } from "../store/navigationTreeStore";
import { AUTO_EXPAND_DELAY_MS, DRAG_ACTIVATION_DISTANCE, NAVIGATION_SCROLL_AREA_SELECTOR } from "../utils/constants";
import { getNavigationAutoScrollDelta } from "../utils/navigationAutoScroll";
import { invalidateNavigationCollisionDetection } from "../utils/navigationCollisionDetection";

const POINTER_SENSOR_OPTIONS = { activationConstraint: { distance: DRAG_ACTIVATION_DISTANCE } };

// dnd-kit swallows the click of the release for 50 ms after a drag stops. A drag called off with Escape is
// released later, and that click would land on the row as a plain click that opens it and drops the selection.
const swallowClickOfRelease = () => {
	const swallow = (event: MouseEvent) => {
		event.preventDefault();
		event.stopPropagation();
	};
	const stop = () => {
		window.removeEventListener("click", swallow, true);
		window.removeEventListener("pointerdown", stop, true);
		window.removeEventListener("keydown", stop, true);
		window.removeEventListener("pointerup", stopAfterClick, true);
	};
	const stopAfterClick = () => setTimeout(stop);

	window.addEventListener("click", swallow, true);
	// A cancel with no release to come (pointercancel, the page hidden) must not eat the next press or key's click.
	window.addEventListener("pointerdown", stop, true);
	window.addEventListener("keydown", stop, true);
	window.addEventListener("pointerup", stopAfterClick, true);
};

export const useNavigationDndBase = (containerRef: RefObject<HTMLDivElement | null>) => {
	const { setDragging, setDragTarget } = useNavigationTreeStore((s) => ({
		setDragging: s.setDragging,
		setDragTarget: s.setDragTarget,
	}));
	const autoExpandTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const autoExpandTargetRef = useRef<string | null>(null);
	const pointerXRef = useRef<number | null>(null);
	const pointerYRef = useRef<number>(0);
	const hasPointerPositionRef = useRef(false);
	const autoScrollFrameRef = useRef<number | null>(null);

	useEffect(() => {
		const onPointerMove = (e: PointerEvent) => {
			if (typeof e.clientX === "number") pointerXRef.current = e.clientX;
			if (typeof e.clientY === "number") {
				pointerYRef.current = e.clientY;
				hasPointerPositionRef.current = true;
			}
		};
		window.addEventListener("pointermove", onPointerMove);
		return () => window.removeEventListener("pointermove", onPointerMove);
	}, []);

	const sensors = useSensors(useSensor(PointerSensor, POINTER_SENSOR_OPTIONS));

	const stopAutoScroll = useCallback(() => {
		if (autoScrollFrameRef.current === null) return;
		cancelAnimationFrame(autoScrollFrameRef.current);
		autoScrollFrameRef.current = null;
	}, []);

	const startAutoScroll = useCallback(() => {
		if (autoScrollFrameRef.current !== null) return;

		const tick = () => {
			const scrollContainer = containerRef.current?.closest<HTMLElement>(NAVIGATION_SCROLL_AREA_SELECTOR);
			if (!scrollContainer) {
				autoScrollFrameRef.current = null;
				return;
			}

			const delta = getNavigationAutoScrollDelta(pointerYRef.current, scrollContainer.getBoundingClientRect());
			if (delta !== 0) {
				const maxScrollTop = scrollContainer.scrollHeight - scrollContainer.clientHeight;
				const nextScrollTop = Math.max(0, Math.min(maxScrollTop, scrollContainer.scrollTop + delta));
				if (nextScrollTop !== scrollContainer.scrollTop) {
					scrollContainer.scrollTop = nextScrollTop;
					invalidateNavigationCollisionDetection();
				}
			}

			autoScrollFrameRef.current = requestAnimationFrame(tick);
		};

		autoScrollFrameRef.current = requestAnimationFrame(tick);
	}, [containerRef]);

	useEffect(() => stopAutoScroll, [stopAutoScroll]);

	const cancelAutoExpand = useCallback(() => {
		if (autoExpandTimerRef.current !== null) {
			clearTimeout(autoExpandTimerRef.current);
			autoExpandTimerRef.current = null;
		}
		autoExpandTargetRef.current = null;
	}, []);

	const scheduleAutoExpand = useCallback(
		(overId: string) => {
			if (autoExpandTargetRef.current === overId) return;
			cancelAutoExpand();
			autoExpandTargetRef.current = overId;
			autoExpandTimerRef.current = setTimeout(() => {
				navigationTreeStore.getState().toggleExpanded(overId, true);
				autoExpandTimerRef.current = null;
			}, AUTO_EXPAND_DELAY_MS);
		},
		[cancelAutoExpand],
	);

	const onDragStart = useCallback(
		({ active }: DragStartEvent) => {
			setDragging(String(active.id));
		},
		[setDragging],
	);

	const finishDrag = useCallback(() => {
		cancelAutoExpand();
		stopAutoScroll();
		setDragging(null);
		setDragTarget(null);
	}, [cancelAutoExpand, stopAutoScroll, setDragging, setDragTarget]);

	const cancelDrag = useCallback(() => {
		swallowClickOfRelease();
		finishDrag();
	}, [finishDrag]);

	const trackPointer = useCallback(({ activatorEvent, delta }: Pick<DragMoveEvent, "activatorEvent" | "delta">) => {
		const pointerX =
			pointerXRef.current !== null
				? pointerXRef.current
				: activatorEvent && "clientX" in activatorEvent && typeof activatorEvent.clientX === "number"
					? activatorEvent.clientX + (delta?.x ?? 0)
					: null;
		const pointerY = hasPointerPositionRef.current
			? pointerYRef.current
			: activatorEvent && "clientY" in activatorEvent && typeof activatorEvent.clientY === "number"
				? activatorEvent.clientY + (delta?.y ?? 0)
				: pointerYRef.current;

		pointerXRef.current = pointerX;
		pointerYRef.current = pointerY;
		hasPointerPositionRef.current = true;
		return { x: pointerX, y: pointerY };
	}, []);

	return {
		sensors,
		onDragStart,
		onDragCancel: cancelDrag,
		finishDrag,
		setDragTarget,
		startAutoScroll,
		cancelAutoExpand,
		scheduleAutoExpand,
		trackPointer,
	};
};
