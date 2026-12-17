import type { TooltipDelayTier } from "@core-ui/timings";
import { cn } from "@core-ui/utils/cn";
import { useOverflowTooltip } from "ics-ui-kit/components/overflow-tooltip";
import { TooltipContent } from "./TooltipContent";
import { Tooltip, TooltipTrigger } from "./TooltipWithContextCheck";
import { useBoundaryDistance } from "./useBoundaryDistance";

type Side = NonNullable<React.ComponentPropsWithoutRef<typeof TooltipContent>["side"]>;

type Align = NonNullable<React.ComponentPropsWithoutRef<typeof TooltipContent>["align"]>;

export type OverflowTooltipProps = {
	children: React.ReactNode;
	triggerTag?: React.ElementType;
	tabIndex?: number;
	className?: string;
	tooltipClassName?: string;
	side?: Side;
	align?: Align;
	offsetBoundarySelector?: string;
	delay?: TooltipDelayTier;
};

export const OverflowTooltip = ({
	children,
	className,
	triggerTag,
	tabIndex,
	tooltipClassName,
	side,
	align,
	offsetBoundarySelector,
	delay,
}: OverflowTooltipProps) => {
	const { open, onOpenChange, ref } = useOverflowTooltip<HTMLDivElement>();
	const boundaryDistance = useBoundaryDistance(ref, offsetBoundarySelector, open && side === "right");
	const TriggerTag = triggerTag || "span";

	return (
		<Tooltip delay={delay} onOpenChange={onOpenChange} open={open}>
			<TooltipTrigger asChild>
				<TriggerTag className={cn(className)} ref={ref} tabIndex={tabIndex}>
					{children}
				</TriggerTag>
			</TooltipTrigger>
			<TooltipContent
				align={align}
				className={cn("max-w-xs", tooltipClassName)}
				extraOffset={boundaryDistance}
				side={side}
			>
				{children}
			</TooltipContent>
		</Tooltip>
	);
};

OverflowTooltip.displayName = "OverflowTooltip";
