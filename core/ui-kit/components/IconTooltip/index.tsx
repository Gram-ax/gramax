import { Icon, type IconCode } from "@ui-kit/Icon";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@ui-kit/Tooltip";
import type { FC, ReactNode } from "react";

interface IconTooltipProps {
	content: ReactNode;
	icon: IconCode;
	iconSize?: "sm" | "md" | "lg";
	iconClassName?: string;
	contentClassName?: string;
	className?: string;
}

export const IconTooltip: FC<IconTooltipProps> = ({
	content,
	icon,
	iconSize = "sm",
	iconClassName,
	contentClassName,
	className,
}) => (
	<TooltipProvider>
		<Tooltip>
			<TooltipTrigger className={className} type="button">
				<Icon className={iconClassName} icon={icon} size={iconSize} />
			</TooltipTrigger>
			<TooltipContent className={contentClassName} focus="default">
				{content}
			</TooltipContent>
		</Tooltip>
	</TooltipProvider>
);
