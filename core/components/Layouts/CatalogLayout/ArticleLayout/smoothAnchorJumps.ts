import safeDecode from "@core/utils/safeDecode";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

const prefersReducedMotion = () => !!window.matchMedia?.(REDUCED_MOTION_QUERY).matches;

/** How the article moves to a block it was sent to: smoothly, unless the reader asked the system for less motion. */
export const articleScrollBehavior = (): ScrollBehavior => (prefersReducedMotion() ? "auto" : "smooth");

const isPlainClick = (event: MouseEvent) =>
	!event.defaultPrevented &&
	event.button === 0 &&
	!event.metaKey &&
	!event.ctrlKey &&
	!event.shiftKey &&
	!event.altKey;

/**
 * `scroll-behavior: smooth` from `base.css` does not reach the article's own scroller. It is set there only for the jump
 * a link click starts: kept on, it would also animate the editor following the caret and the reset on article change.
 */
export const smoothAnchorJumps = (scroller: HTMLElement) => {
	let release: ReturnType<typeof setTimeout>;

	const onClick = (event: MouseEvent) => {
		if (!isPlainClick(event)) return;
		const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
		if (!(link instanceof HTMLAnchorElement) || !link.hash) return;

		if (link.origin !== location.origin || link.pathname !== location.pathname || link.search !== location.search)
			return;

		const target = document.getElementById(safeDecode(link.hash.substring(1)));
		if (!target || !scroller.contains(target) || prefersReducedMotion()) return;

		scroller.style.scrollBehavior = "smooth";
		// WebKit scrolls with the behaviour of the last computed style, and the inline one set above is not in it yet.
		getComputedStyle(scroller).scrollBehavior;
		clearTimeout(release);
		// The browser starts the jump right after this handler returns, and a started jump keeps its behaviour.
		release = setTimeout(() => scroller.style.removeProperty("scroll-behavior"));
	};

	document.addEventListener("click", onClick);
	return () => {
		document.removeEventListener("click", onClick);
		clearTimeout(release);
		scroller.style.removeProperty("scroll-behavior");
	};
};
