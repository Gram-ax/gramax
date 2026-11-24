import {
	type FocusEvent,
	type KeyboardEvent,
	type PointerEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";

const CLOSE_DELAY_MS = 200;
const TAB_STOP = 'button, input, [tabindex]:not([tabindex="-1"])';

// Portaled to the end of the page, the popover is out of the Tab order: Tab is led in from its button and out through it.
const usePopoverTabOrder = (open: boolean) => {
	const trigger = useRef<HTMLButtonElement>(null);
	const content = useRef<HTMLDivElement>(null);

	return {
		trigger,
		content,
		focusTrigger: () => {
			if (content.current?.contains(document.activeElement)) trigger.current?.focus();
		},
		tabIntoContent: (event: KeyboardEvent<HTMLElement>) => {
			if (event.key !== "Tab" || event.shiftKey || !open) return;
			const stop = content.current?.querySelector<HTMLElement>(TAB_STOP);
			if (!stop || stop.getClientRects().length === 0) return;
			event.preventDefault();
			stop.focus();
		},
		tabOutOfContent: (event: KeyboardEvent<HTMLElement>) => {
			if (event.key !== "Tab") return;
			if (event.shiftKey) event.preventDefault();
			trigger.current?.focus();
		},
	};
};

const useHoverPopover = (onOpenChange: (open: boolean) => void) => {
	const [open, setOpen] = useState(false);
	const inside = useRef({ pointer: false, focus: false });
	const closing = useRef<ReturnType<typeof setTimeout>>(null);
	const tabOrder = usePopoverTabOrder(open);

	const cancelClose = () => {
		if (closing.current) clearTimeout(closing.current);
		closing.current = null;
	};

	const change = useCallback(
		(next: boolean) => {
			setOpen(next);
			onOpenChange(next);
		},
		[onOpenChange],
	);

	const follow = () => {
		cancelClose();
		if (inside.current.pointer || inside.current.focus) return change(true);
		closing.current = setTimeout(() => change(false), CLOSE_DELAY_MS);
	};

	useEffect(
		() => () => {
			if (closing.current) clearTimeout(closing.current);
		},
		[],
	);

	const pointer = (over: boolean) => (event: PointerEvent) => {
		if (event.pointerType !== "mouse") return;
		inside.current.pointer = over;
		follow();
	};

	// Focus moving between the button and the popover blurs one before it focuses the other: the delay bridges it.
	const blur = () => {
		inside.current.focus = false;
		follow();
	};

	return {
		open,
		close: () => {
			tabOrder.focusTrigger();
			inside.current = { pointer: false, focus: false };
			cancelClose();
			change(false);
		},
		triggerProps: {
			ref: tabOrder.trigger,
			onPointerEnter: pointer(true),
			onPointerLeave: pointer(false),
			onFocus: (event: FocusEvent<HTMLElement>) => {
				inside.current.focus = event.currentTarget.matches(":focus-visible");
				follow();
			},
			onBlur: blur,
			onKeyDown: tabOrder.tabIntoContent,
		},
		contentProps: {
			ref: tabOrder.content,
			onPointerEnter: pointer(true),
			onPointerLeave: pointer(false),
			// A slider focuses its thumb on a press, and Chromium may call that focus visible: under the mouse it holds nothing.
			onFocus: (event: FocusEvent<HTMLElement>) => {
				inside.current.focus =
					!inside.current.pointer &&
					event.target instanceof Element &&
					event.target.matches(":focus-visible");
				follow();
			},
			onBlur: blur,
			onKeyDown: tabOrder.tabOutOfContent,
		},
	};
};

export default useHoverPopover;
