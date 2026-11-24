import type { SwipeDirection } from "./SwipeGesture";

const SCROLLABLE_OVERFLOW = new Set(["auto", "scroll", "overlay"]);
const CLIPPED_OVERFLOW = new Set(["hidden", "clip"]);

const isViewportScroller = (element: Element) => {
	const document = element.ownerDocument;
	return element === (document.scrollingElement ?? document.documentElement);
};

// CSS hands the viewport the overflow of <body> while <html> keeps the default `visible`.
const viewportOverflowX = (root: Element) => {
	const { overflowX } = getComputedStyle(root);
	return overflowX === "visible" ? getComputedStyle(root.ownerDocument.body).overflowX : overflowX;
};

const isUserScrollable = (element: Element) => {
	if (element instanceof HTMLInputElement) return true;
	if (isViewportScroller(element)) return !CLIPPED_OVERFLOW.has(viewportOverflowX(element));
	return SCROLLABLE_OVERFLOW.has(getComputedStyle(element).overflowX);
};

const hasRoomToScroll = (element: Element, direction: SwipeDirection) =>
	direction === "back" ? element.scrollLeft > 0 : element.scrollLeft + element.clientWidth < element.scrollWidth - 1;

const startElement = (target: EventTarget | null) => {
	if (target instanceof Element) return target;
	if (target instanceof Node) return target.parentElement;
	return null;
};

const canScrollHorizontally = (target: EventTarget | null, direction: SwipeDirection): boolean => {
	for (let element = startElement(target); element; element = element.parentElement) {
		if (element.scrollWidth <= element.clientWidth) continue;
		if (isUserScrollable(element) && hasRoomToScroll(element, direction)) return true;
	}
	return false;
};

export default canScrollHorizontally;
