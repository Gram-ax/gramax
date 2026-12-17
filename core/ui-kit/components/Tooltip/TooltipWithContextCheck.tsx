import { delayOf, type TooltipDelayTier, tooltipDelay } from "@core-ui/timings";
import { lastInputWasKeyboard } from "@ui-kit/Tooltip/lastInput";
import {
	Tooltip as UiKitTooltip,
	TooltipProvider as UiKitTooltipProvider,
	TooltipTrigger as UiKitTooltipTrigger,
} from "ics-ui-kit/components/tooltip";
import {
	type ComponentPropsWithoutRef,
	createContext,
	type FocusEvent,
	forwardRef,
	type MouseEvent,
	type PointerEvent,
	useContext,
	useRef,
	useState,
} from "react";

const TooltipProviderContext = createContext<true | undefined>(undefined);

/** Set by a `Tooltip` with `showOnTouch`: opens it on a tap, which Radix ignores. */
const TouchTooltipContext = createContext<(() => void) | undefined>(undefined);

export const useIsTouchTooltip = () => useContext(TouchTooltipContext) !== undefined;

/** False until the tooltip first opens: a closed one does not mount its content. Outside our `Tooltip` — true. */
const TooltipHasOpenedContext = createContext(true);

export const useTooltipHasOpened = () => useContext(TooltipHasOpenedContext);

export const TooltipProvider = ({
	delayDuration = tooltipDelay.standard,
	skipDelayDuration = tooltipDelay.skip,
	...props
}: ComponentPropsWithoutRef<typeof UiKitTooltipProvider>) => {
	return (
		<TooltipProviderContext.Provider value={true}>
			<UiKitTooltipProvider delayDuration={delayDuration} skipDelayDuration={skipDelayDuration} {...props} />
		</TooltipProviderContext.Provider>
	);
};

/**
 * A raw `delayDuration` is deliberately not accepted: hover delays are a product-wide decision,
 * so a call site picks a named tier from `timings.ts` and gets nothing else. Omitting `delay`
 * means the standard one, resolved here: the nearest provider may be a foreign one, like the
 * no-delay provider ics-ui-kit's SidebarProvider mounts around the whole catalog page.
 *
 * `showOnTouch` keeps the tooltip on touch screens: a tap on the trigger opens it, a tap outside
 * closes it. Use it only where the tooltip is the sole way to read its text.
 *
 * `interactive` keeps it open while the pointer travels to it, for a link or a button inside. Off by
 * default: Radix keeps a tooltip open over the hull of its trigger and content, and next to a wide
 * tooltip that hull covers the neighbouring buttons, whose own tooltips then never showed.
 */
type TooltipProps = Omit<ComponentPropsWithoutRef<typeof UiKitTooltip>, "delayDuration" | "disableHoverableContent"> & {
	delay?: TooltipDelayTier;
	showOnTouch?: boolean;
	interactive?: boolean;
	/** Stays on the shared provider, so it opens at once after a neighbour, like the buttons of a toolbar. */
	chained?: boolean;
};

export const Tooltip = ({ delay, showOnTouch, chained, interactive = false, onOpenChange, ...props }: TooltipProps) => {
	const isInsideProvider = useContext(TooltipProviderContext);
	const [hasOpened, setHasOpened] = useState(false);
	if (props.open === true && !hasOpened) setHasOpened(true);
	const changeOpen = (open: boolean) => {
		if (open) setHasOpened(true);
		onOpenChange?.(open);
	};
	if (!isInsideProvider) {
		// biome-ignore lint/suspicious/noConsole: a hint for the developer; the kit does not depend on the logger
		console.error("[Tooltip] Tooltip rendered outside of TooltipProvider context.");
	}
	// After the spread, not before: a `delayDuration` smuggled in through a spread or an `as any`
	// must not win over the named tier.
	const delayDuration = delayOf(delay ?? "standard");
	const tooltip = (
		<TooltipHasOpenedContext.Provider value={hasOpened || props.open === true || props.defaultOpen === true}>
			{showOnTouch ? (
				<TouchTooltip
					{...props}
					delayDuration={delayDuration}
					disableHoverableContent={!interactive}
					onOpenChange={changeOpen}
				/>
			) : (
				<UiKitTooltip
					{...props}
					delayDuration={delayDuration}
					disableHoverableContent={!interactive}
					onOpenChange={changeOpen}
				/>
			)}
		</TooltipHasOpenedContext.Provider>
	);
	// Radix reports an open to the provider even when a controlled `open` refuses it, and no close
	// follows: a shared provider would then skip the pause for every tooltip in the app.
	if ("open" in props && !chained) return <TooltipProvider>{tooltip}</TooltipProvider>;
	return tooltip;
};

const TouchTooltip = ({ open, onOpenChange, ...props }: ComponentPropsWithoutRef<typeof UiKitTooltip>) => {
	const [isOpen, setIsOpen] = useState(props.defaultOpen ?? false);

	const changeOpen = (value: boolean) => {
		setIsOpen(value);
		onOpenChange?.(value);
	};

	return (
		<TouchTooltipContext.Provider value={() => changeOpen(true)}>
			<UiKitTooltip {...props} onOpenChange={changeOpen} open={open ?? isOpen} />
		</TouchTooltipContext.Provider>
	);
};

// Radix opens on every focus of the trigger, so a menu or a dialog that hands focus back after a mouse pick
// showed the hint over a button nobody pointed at. `:focus-visible` cannot tell them apart: a menu opened by
// the pointer focuses its content from script, and Chromium marks that focus and the one handed back as visible.
const openOnKeyboardFocusOnly = (event: FocusEvent<HTMLButtonElement>) => {
	if (!lastInputWasKeyboard()) event.preventDefault();
};

export const TooltipTrigger = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<typeof UiKitTooltipTrigger>>(
	({ onPointerDown, onClick, onFocus, ...props }, ref) => {
		const openByTouch = useContext(TouchTooltipContext);
		const pointerTypeRef = useRef<string>();

		const handleFocus = (event: FocusEvent<HTMLButtonElement>) => {
			onFocus?.(event);
			openOnKeyboardFocusOnly(event);
		};

		if (!openByTouch)
			return (
				<UiKitTooltipTrigger
					{...props}
					onClick={onClick}
					onFocus={handleFocus}
					onPointerDown={onPointerDown}
					ref={ref}
				/>
			);

		const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
			pointerTypeRef.current = event.pointerType;
			onPointerDown?.(event);
		};

		const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
			onClick?.(event);
			if (pointerTypeRef.current !== "touch") return;
			// Radix closes the tooltip on a click unless the event is prevented.
			event.preventDefault();
			openByTouch();
		};

		return (
			<UiKitTooltipTrigger
				{...props}
				onClick={handleClick}
				onFocus={handleFocus}
				onPointerDown={handlePointerDown}
				ref={ref}
			/>
		);
	},
);

TooltipTrigger.displayName = "TooltipTrigger";
