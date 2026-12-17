import { cn } from "@core-ui/utils/cn";
import { glassPanelStyles } from "@ui-kit/GlassPanel";
import { TooltipContent as UiKitTooltipContent } from "ics-ui-kit/components/tooltip";
import type { ExtractComponentGeneric } from "../../lib/extractComponentGeneric";
import { VIEWPORT_PADDING } from "../../lib/floating";
import { useIsTouchTooltip, useTooltipHasOpened } from "./TooltipWithContextCheck";

type UiKitTooltipContentProps = ExtractComponentGeneric<typeof UiKitTooltipContent>;

export const TOOLTIP_SIDE_OFFSET = 4;

/** The panel glass with a small edge; the legacy Tippy tooltip takes it too, so the app has one tooltip. */
export const tooltipSurface = (className?: string) =>
	glassPanelStyles({
		material: "panel",
		elevation: "sm",
		className: cn("block rounded-lg border-0 text-primary-fg", className),
	});

type TooltipContentProps = Omit<UiKitTooltipContentProps, "focus" | "sideOffset"> & {
	/** Added to the gap, for a tooltip that must clear something beside its trigger. */
	extraOffset?: number;
};

export const TooltipContent = (props: TooltipContentProps) => {
	const {
		children,
		className,
		extraOffset = 0,
		style = { maxWidth: "20rem" },
		collisionPadding = VIEWPORT_PADDING,
		...otherProps
	} = props;
	const isTouchTooltip = useIsTouchTooltip();
	// A closed tooltip renders nothing, yet mounting its portal, popper and presence on every trigger costs: six per home card.
	const hasOpened = useTooltipHasOpened();
	if (!hasOpened && !otherProps.forceMount) return null;
	return (
		<UiKitTooltipContent
			{...otherProps}
			className={tooltipSurface(cn(className, !isTouchTooltip && "hidden sm:block [@media(hover:none)]:hidden"))}
			collisionPadding={collisionPadding}
			sideOffset={TOOLTIP_SIDE_OFFSET + extraOffset}
			style={style}
		>
			{children}
		</UiKitTooltipContent>
	);
};
