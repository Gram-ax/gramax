import { cn } from "@core-ui/utils/cn";
import { type ReactNode, type TransitionEvent, useLayoutEffect, useRef, useState } from "react";

const ENTER_MS = 200;
const EXIT_MS = 150;
/** A fallback for a lost `transitionend`, such as in a background tab. */
const SETTLE_SLACK_MS = 80;

const prefersReducedMotion = () =>
	typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

interface ConditionalRevealProps {
	visible: boolean;
	children: ReactNode;
	/** Off for changes the user did not cause, such as restoring saved answers: they apply at once. */
	animate?: boolean;
	/** Called before hiding when focus is inside, so focus does not stay on content that is about to unmount. */
	onHideWithFocus?: () => void;
	/** Extra classes for the collapsed state, such as a negative margin that takes back the parent's gap. */
	closedClassName?: string;
}

/**
 * Animates content that a condition shows or hides: height, opacity and a small vertical shift. The first render
 * is not animated; hidden content stays mounted only for the exit animation and is inert meanwhile.
 */
export const ConditionalReveal = ({
	visible,
	children,
	onHideWithFocus,
	animate = true,
	closedClassName,
}: ConditionalRevealProps) => {
	const [mounted, setMounted] = useState(visible);
	const [shown, setShown] = useState(visible);
	const [animating, setAnimating] = useState(false);
	const ref = useRef<HTMLDivElement>(null);
	const onHideWithFocusRef = useRef(onHideWithFocus);
	onHideWithFocusRef.current = onHideWithFocus;

	// biome-ignore lint/correctness/useExhaustiveDependencies: only a visibility change starts a transition
	useLayoutEffect(() => {
		const reduced = !animate || prefersReducedMotion();
		if (visible) {
			setMounted(true);
			if (reduced) {
				setShown(true);
				setAnimating(false);
				return;
			}
			setAnimating(true);
			// Two frames: the collapsed styles must be painted once, or the browser skips the transition.
			let frame = requestAnimationFrame(() => {
				frame = requestAnimationFrame(() => setShown(true));
			});
			const timer = setTimeout(() => setAnimating(false), ENTER_MS + SETTLE_SLACK_MS);
			return () => {
				cancelAnimationFrame(frame);
				clearTimeout(timer);
			};
		}

		if (ref.current?.contains(document.activeElement)) onHideWithFocusRef.current?.();
		setShown(false);
		if (reduced) {
			setMounted(false);
			setAnimating(false);
			return;
		}
		setAnimating(true);
		const timer = setTimeout(() => {
			setMounted(false);
			setAnimating(false);
		}, EXIT_MS + SETTLE_SLACK_MS);
		return () => clearTimeout(timer);
	}, [visible]);

	const settle = (event: TransitionEvent<HTMLDivElement>) => {
		if (event.target !== event.currentTarget || event.propertyName !== "grid-template-rows") return;
		setAnimating(false);
		if (!shown) setMounted(false);
	};

	if (!mounted) return null;

	return (
		<div
			aria-hidden={shown ? undefined : true}
			className={cn(
				"grid transition-[grid-template-rows,opacity,transform,margin] motion-reduce:transition-none",
				shown
					? "translate-y-0 grid-rows-[1fr] opacity-100 duration-200 ease-out"
					: cn("-translate-y-1 grid-rows-[0fr] opacity-0 duration-150 ease-in", closedClassName),
			)}
			data-condition-state={shown ? "open" : "closed"}
			onTransitionEnd={settle}
			ref={(node) => {
				ref.current = node;
				node?.toggleAttribute("inert", !shown);
			}}
		>
			<div className={cn("min-h-0 min-w-0", (animating || !shown) && "overflow-hidden")}>{children}</div>
		</div>
	);
};
