import { useEffect } from "react";

const GLIDE = "transform 160ms ease-out";

/**
 * When the block a panel hangs from grows — a side was taken and the text got longer — the panel
 * glides to its new place instead of jumping. Scrolling moves the block with the panel and stays instant.
 */
const useGlideOnReposition = (content: HTMLElement | null, trigger: HTMLElement | null) => {
	useEffect(() => {
		const placed = content?.parentElement;
		if (!content || !placed || !trigger) return;
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

		const offset = () => placed.getBoundingClientRect().top - trigger.getBoundingClientRect().top;
		let last = offset();

		// The popper moves its wrapper by rewriting the wrapper's inline style.
		const observer = new MutationObserver(() => {
			const next = offset();
			const shift = last - next;
			last = next;
			// The popper places the panel while it is still zooming in: taking that for a move would play
			// a glide over the opening animation.
			const opening = content.getAnimations().some((animation) => animation.playState === "running");
			if (!shift || opening) return;
			content.style.transition = "none";
			content.style.transform = `translateY(${shift}px)`;
			requestAnimationFrame(() => {
				content.style.transition = GLIDE;
				content.style.transform = "";
			});
		});
		observer.observe(placed, { attributeFilter: ["style"] });

		return () => observer.disconnect();
	}, [content, trigger]);
};

export default useGlideOnReposition;
