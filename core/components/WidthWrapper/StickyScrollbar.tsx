import { useArticleToolbarOffsetStore } from "@ext/markdown/core/edit/logic/Toolbar/useArticleToolbarOffset";
import { type RefObject, useCallback, useEffect, useRef } from "react";

interface StickyScrollbarProps {
	scrollRef: RefObject<HTMLDivElement>;
	scrollWidth: number;
}

const StickyScrollbar = ({ scrollRef, scrollWidth }: StickyScrollbarProps) => {
	const trackRef = useRef<HTMLDivElement>(null);
	const toolbarOffset = useArticleToolbarOffsetStore((state) => state.offset);

	useEffect(() => {
		const scroll = scrollRef.current;
		const track = trackRef.current;
		if (!scroll || !track) return;

		const syncTrack = () => {
			if (track.scrollLeft !== scroll.scrollLeft) track.scrollLeft = scroll.scrollLeft;
		};

		syncTrack();
		scroll.addEventListener("scroll", syncTrack, { passive: true });
		return () => scroll.removeEventListener("scroll", syncTrack);
	}, [scrollRef]);

	const syncScroll = useCallback(() => {
		const scroll = scrollRef.current;
		const track = trackRef.current;
		if (!scroll || !track || scroll.scrollLeft === track.scrollLeft) return;
		scroll.scrollLeft = track.scrollLeft;
	}, [scrollRef]);

	return (
		<div
			aria-hidden
			className="sticky z-[3] h-[var(--scroll-width)] overflow-x-auto overflow-y-hidden print:hidden"
			contentEditable={false}
			data-testid="sticky-scrollbar"
			onScroll={syncScroll}
			ref={trackRef}
			style={{ bottom: `calc(${toolbarOffset}px + 0.25rem)` }}
		>
			<div className="h-px" style={{ width: scrollWidth }} />
		</div>
	);
};

export default StickyScrollbar;
