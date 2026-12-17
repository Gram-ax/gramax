import { cn } from "@core-ui/utils/cn";
import { OverflowTooltip } from "@ui-kit/Tooltip/OverflowTooltip";
import type { ReactNode } from "react";

const CLAMP = {
	1: "line-clamp-1",
	2: "line-clamp-2 whitespace-normal break-words",
} as const;

interface ReportTextProps {
	children: ReactNode;
	lines?: keyof typeof CLAMP;
	className?: string;
}

/** Every text of a feedback report: its lines, the end of the last one fading when cut, the whole text in a tooltip. */
export const ReportText = ({ children, lines = 1, className }: ReportTextProps) => (
	<OverflowTooltip
		className={cn("max-w-full", CLAMP[lines], className)}
		tooltipClassName="max-w-md whitespace-pre-wrap break-words"
	>
		{children}
	</OverflowTooltip>
);
