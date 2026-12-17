import { Icon, type IconCode } from "@ui-kit/Icon";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@ui-kit/Tooltip";
import type { FC, ReactNode } from "react";

interface IconTooltipProps {
	"aria-label"?: string;
	content: ReactNode;
	icon: IconCode;
	iconSize?: "sm" | "md" | "lg";
	iconClassName?: string;
	contentClassName?: string;
	className?: string;
	showOnTouch?: boolean;
}

export const IconTooltip: FC<IconTooltipProps> = ({
	"aria-label": label,
	content,
	icon,
	iconSize = "sm",
	iconClassName,
	contentClassName,
	className,
	showOnTouch,
}) => (
	<TooltipProvider>
		<Tooltip showOnTouch={showOnTouch}>
			<TooltipTrigger aria-label={label} className={className} type="button">
				<Icon className={iconClassName} icon={icon} size={iconSize} />
			</TooltipTrigger>
			<TooltipContent className={contentClassName}>{content}</TooltipContent>
		</Tooltip>
	</TooltipProvider>
);
