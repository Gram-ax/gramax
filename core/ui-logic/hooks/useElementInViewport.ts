import ViewportIntersectionService from "@core-ui/ContextServices/ViewportIntersection";
import { useScrollPositionStore } from "@core-ui/stores/ScrollPositionStore";
import { type RefObject, useCallback, useEffect, useState } from "react";

interface UseElementInViewportOptions {
	rootMargin?: string;
	enabled?: boolean;
}

const useElementInViewport = (
	ref: RefObject<Element>,
	{ rootMargin = "0px", enabled = true }: UseElementInViewportOptions = {},
): boolean => {
	const viewportIntersectionService = ViewportIntersectionService.value;
	const isRestoringScrollPosition = useScrollPositionStore((state) => state.isRestoringScrollPosition);
	const canObserve = enabled && !isRestoringScrollPosition && typeof IntersectionObserver !== "undefined";
	const [hasEnteredViewport, setHasEnteredViewport] = useState(false);
	const markAsEntered = useCallback(() => setHasEnteredViewport(true), []);

	useEffect(() => {
		if (!canObserve) markAsEntered();
	}, [canObserve, markAsEntered]);

	useEffect(() => {
		if (!canObserve || hasEnteredViewport) return;
		const element = ref.current;
		if (!element) return;

		return viewportIntersectionService.observe(element, rootMargin, markAsEntered);
	}, [ref, rootMargin, canObserve, hasEnteredViewport, markAsEntered]);

	return !canObserve || hasEnteredViewport;
};

export default useElementInViewport;
