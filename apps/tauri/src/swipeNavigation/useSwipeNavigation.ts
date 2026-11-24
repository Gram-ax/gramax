import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { useEffect, useRef } from "react";
import { useHistoryAvailabilityStore } from "../HistoryAvailabilityStore";
import canScrollHorizontally from "./canScrollHorizontally";
import SwipeGesture, { type SwipeDirection, type SwipeUpdate } from "./SwipeGesture";

type TrackpadScroll = "began" | "ended";

const TRACKPAD_SCROLL_EVENT = "trackpad-scroll";

const ARROW_STATE: Record<SwipeUpdate["type"], string> = {
	progress: "tracking",
	commit: "committed",
	cancel: "cancelled",
};

const canNavigate = (direction: SwipeDirection) => {
	const { canGoBack, canGoForward } = useHistoryAvailabilityStore.getState();
	return direction === "back" ? canGoBack : canGoForward;
};

const navigate = (direction: SwipeDirection) => {
	if (direction === "back") history.back();
	else history.forward();
};

const canStartSwipe = (event: WheelEvent) => (direction: SwipeDirection) =>
	!event.ctrlKey &&
	!event.defaultPrevented &&
	canNavigate(direction) &&
	!canScrollHorizontally(event.target, direction);

const setData = (element: HTMLElement, key: string, value: string) => {
	if (element.dataset[key] !== value) element.dataset[key] = value;
};

const setProgress = (element: HTMLElement, progress: number) => {
	const value = String(progress);
	if (element.style.getPropertyValue("--swipe-progress") !== value)
		element.style.setProperty("--swipe-progress", value);
};

const renderArrow = (arrow: HTMLElement, update: SwipeUpdate) => {
	setData(arrow, "state", ARROW_STATE[update.type]);
	if (update.type === "commit") return;

	const progress = update.type === "progress" ? update.progress : 0;
	setProgress(arrow, progress);
	setData(arrow, "armed", String(progress >= 1));
};

const useSwipeNavigation = () => {
	const backRef = useRef<HTMLDivElement>(null);
	const forwardRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const gesture = new SwipeGesture();
		const pendingUpdates: Record<SwipeDirection, SwipeUpdate | null> = { back: null, forward: null };
		let frame: number | null = null;

		const flush = () => {
			frame = null;
			for (const [direction, ref] of [
				["back", backRef],
				["forward", forwardRef],
			] as const) {
				const update = pendingUpdates[direction];
				pendingUpdates[direction] = null;
				if (update && ref.current) renderArrow(ref.current, update);
			}
		};

		const apply = (update: SwipeUpdate | null) => {
			if (!update) return;
			if (update.type === "commit") navigate(update.direction);
			pendingUpdates[update.direction] = update;
			frame ??= requestAnimationFrame(flush);
		};

		const onWheel = (event: WheelEvent) => apply(gesture.wheel(event, canStartSwipe(event)));

		window.addEventListener("wheel", onWheel, { passive: true });
		const unlisten = getCurrentWebviewWindow().listen<TrackpadScroll>(TRACKPAD_SCROLL_EVENT, (event) =>
			apply(event.payload === "began" ? gesture.begin() : gesture.end()),
		);

		return () => {
			window.removeEventListener("wheel", onWheel);
			void unlisten.then((stop) => stop());
			if (frame !== null) cancelAnimationFrame(frame);
		};
	}, []);

	return { backRef, forwardRef };
};

export default useSwipeNavigation;
