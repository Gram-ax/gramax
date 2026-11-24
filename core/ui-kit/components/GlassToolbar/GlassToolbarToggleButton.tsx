import { cn } from "@core-ui/utils/cn";
import { useFocusKeepingPress } from "@ui-kit/hooks/useFocusKeepingPress";
import { DisabledReason, Tooltip, TooltipContent, TooltipShortcut, TooltipTrigger } from "@ui-kit/Tooltip";
import { GlassToolbarButton as UiKitGlassToolbarButton } from "ics-ui-kit/components/glass-toolbar";
import { forwardRef, useCallback, useState } from "react";
import { tv, type VariantProps } from "tailwind-variants";
import type { ExtractComponentGeneric } from "../../lib/extractComponentGeneric";

type UiKitGlassToolbarButtonProps = ExtractComponentGeneric<typeof UiKitGlassToolbarButton>;

const glassToolbarToggleButtonStyles = tv({
	base: "disabled:pointer-events-none disabled:opacity-50",
	variants: {
		status: {
			default: "hover:bg-alpha-high-90 data-[state=on]:bg-alpha-high-80 aria-expanded:bg-alpha-high-80",
			warning: [
				"bg-status-warning-bg text-status-warning-fg",
				"active:bg-status-warning-bg-hover lg:hover:bg-status-warning-bg-hover",
				"data-[state=on]:bg-status-warning-bg-hover aria-expanded:bg-status-warning-bg-hover",
			],
		},
	},
	defaultVariants: {
		status: "default",
	},
});

export interface GlassToolbarToggleButtonProps
	extends UiKitGlassToolbarButtonProps,
		VariantProps<typeof glassToolbarToggleButtonStyles> {
	active?: boolean;
	tooltipText?: string;
	tooltipHidden?: boolean;
	/**
	 * Why the button is off right now. A button turned off by the native attribute drops out of the
	 * tab order and stops receiving pointer events, so without this its tooltip reaches nobody.
	 */
	disabledReason?: string;
	hotKey?: string;
	focusable?: boolean;
}

export const GlassToolbarToggleButton = forwardRef<HTMLButtonElement, GlassToolbarToggleButtonProps>((props, ref) => {
	const {
		tooltipText,
		tooltipHidden = false,
		disabledReason,
		hotKey,
		active,
		focusable,
		onClick,
		onMouseDown,
		className,
		status,
		...otherProps
	} = props;
	const state = active ? "on" : "off";

	const handleClick = useCallback(
		(e: React.MouseEvent<HTMLButtonElement>) => {
			if (!focusable) e.preventDefault();
			onClick?.(e);
		},
		[onClick, focusable],
	);

	const handleMouseDown = useFocusKeepingPress(focusable, onMouseDown);
	const [tooltipOpen, setTooltipOpen] = useState(false);

	const button = (
		<UiKitGlassToolbarButton
			aria-label={tooltipText}
			ref={ref}
			{...otherProps}
			className={cn(glassToolbarToggleButtonStyles({ className, status }))}
			data-state={state}
			onClick={handleClick}
			onMouseDown={handleMouseDown}
		/>
	);

	// A button turned off by the native attribute takes no pointer events and leaves the tab order,
	// so its tooltip opens for nobody. The reason is handed over instead, on hover and on focus alike.
	if (otherProps.disabled && (disabledReason || tooltipText))
		return (
			<DisabledReason
				reason={
					<div className="flex flex-col gap-0.5 whitespace-pre-line">
						{tooltipText}
						{disabledReason && <span className="text-inverse-secondary-fg">{disabledReason}</span>}
					</div>
				}
			>
				{button}
			</DisabledReason>
		);

	if (!tooltipText && !hotKey) return button;

	return (
		<Tooltip chained onOpenChange={setTooltipOpen} open={tooltipOpen && !tooltipHidden}>
			{(hotKey || tooltipText) && (
				<TooltipContent sideOffset={2}>
					<div className="flex items-center gap-2 whitespace-pre-line">
						{tooltipText}
						{hotKey && <TooltipShortcut className="p-0" inverse value={hotKey} />}
					</div>
				</TooltipContent>
			)}
			<TooltipTrigger asChild>{button}</TooltipTrigger>
		</Tooltip>
	);
});
