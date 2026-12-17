import { useEffect } from "react";

const GLIDE = "transform 160ms ease-out";

const SCROLL_COOLDOWN_MS = 120;

const useGlideOnReposition = (content: HTMLElement | null, trigger: HTMLElement | null) => {
	useEffect(() => {
		const placed = content?.parentElement;
		if (!content || !placed || !trigger) return;
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

		const offset = () => placed.getBoundingClientRect().top - trigger.getBoundingClientRect().top;
		let last = offset();
		let lastScrollAt = 0;

		const onScroll = () => {
			lastScrollAt = performance.now();
			last = offset();
			content.style.transition = "";
			content.style.transform = "";
		};

		const observer = new MutationObserver(() => {
			const next = offset();
			const shift = last - next;
			last = next;
			if (performance.now() - lastScrollAt < SCROLL_COOLDOWN_MS) return;
			const opening = content.getAnimations().some((animation) => animation.playState === "running");
			if (!shift || opening) return;
			content.style.transition = "none";
			content.style.transform = `translateY(${shift}px)`;
			requestAnimationFrame(() => {
				if (performance.now() - lastScrollAt < SCROLL_COOLDOWN_MS) {
					content.style.transition = "";
					content.style.transform = "";
					return;
				}
				content.style.transition = GLIDE;
				content.style.transform = "";
			});
		});
		window.addEventListener("scroll", onScroll, { capture: true, passive: true });
		observer.observe(placed, { attributeFilter: ["style"] });

		return () => {
			window.removeEventListener("scroll", onScroll, { capture: true });
			observer.disconnect();
		};
	}, [content, trigger]);
};

export default useGlideOnReposition;
