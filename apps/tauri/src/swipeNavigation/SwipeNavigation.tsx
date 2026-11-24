import { Icon } from "@ui-kit/Icon";
import type { RefObject } from "react";
import type { SwipeDirection } from "./SwipeGesture";
import useSwipeNavigation from "./useSwipeNavigation";

const ARROW_TRANSLATE: Record<SwipeDirection, string> = {
	back: "calc((100% + 1rem) * var(--swipe-progress, 0) - 100%) 0",
	forward: "calc(100% - (100% + 1rem) * var(--swipe-progress, 0)) 0",
};

const ARROW_CLASS_NAME = [
	"pointer-events-none fixed top-1/2 z-[var(--z-index-swipe-navigation)] -mt-5 flex size-10 items-center justify-center rounded-full",
	"bg-secondary-bg text-primary-fg shadow-soft-md opacity-[var(--swipe-progress,0)]",
	"motion-safe:transition-[translate,opacity,transform,background-color,color] motion-safe:duration-200 motion-safe:ease-out",
	"motion-safe:data-[state=tracking]:transition-[transform,background-color,color] motion-safe:data-[state=tracking]:duration-200 motion-safe:data-[state=tracking]:ease-out",
	"data-[armed=true]:scale-110 data-[armed=true]:bg-primary-accent data-[armed=true]:text-primary-bg",
	"data-[state=committed]:opacity-0",
].join(" ");

interface SwipeArrowProps {
	direction: SwipeDirection;
	arrowRef: RefObject<HTMLDivElement>;
}

const SwipeArrow = ({ direction, arrowRef }: SwipeArrowProps) => (
	<div
		aria-hidden
		className={`${ARROW_CLASS_NAME} ${direction === "back" ? "left-0" : "right-0"}`}
		ref={arrowRef}
		style={{ translate: ARROW_TRANSLATE[direction] }}
	>
		<Icon icon={direction === "back" ? "arrow-left" : "arrow-right"} size="md" />
	</div>
);

const SwipeNavigation = () => {
	const { backRef, forwardRef } = useSwipeNavigation();

	return (
		<>
			<SwipeArrow arrowRef={backRef} direction="back" />
			<SwipeArrow arrowRef={forwardRef} direction="forward" />
		</>
	);
};

export default SwipeNavigation;
