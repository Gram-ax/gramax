import { cn } from "@core-ui/utils/cn";
import type { DiffLineType } from "@ext/git/core/Diff/logic/model/DiffLine";
import t from "@ext/localization/locale/translate";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import type { CSSProperties, ReactNode } from "react";

export type DiffLinePlacement = { top: number; height: number; left: number | string };

const CLICK_AREA = "20px";

interface DiffLineContainerProps {
	children: ReactNode;
	type: DiffLineType;
	placement: DiffLinePlacement;
	interactive?: boolean;
	/**
	 * The line holds its own control, which carries the name instead of the container.
	 *
	 * `img` is children-presentational: assistive tech prunes everything inside it, so a button in
	 * there cannot be found or activated at all.
	 */
	hasControl?: boolean;
	tooltipText?: string;
	tooltipOffset?: [number, number];
	onClick?: () => void;
	className?: string;
}

export const DiffLineContainer = ({
	children,
	type,
	placement,
	interactive,
	hasControl,
	tooltipText,
	tooltipOffset,
	onClick,
	className,
}: DiffLineContainerProps) => {
	const style: CSSProperties = { ...placement, width: CLICK_AREA };
	const label = tooltipText ?? (type === "comment" ? undefined : t(`diff.type.${type}`));
	const classes = cn(
		"diff-line absolute opacity-50 hover:opacity-100",
		`diff-line-${type}`,
		interactive && "has-content hover:cursor-pointer",
		className,
	);
	const container = hasControl ? (
		<div className={classes} onClick={onClick} style={style}>
			{children}
		</div>
	) : (
		<div aria-label={label} className={classes} onClick={onClick} role="img" style={style}>
			{children}
		</div>
	);

	if (!tooltipText) return container;

	return (
		<Tooltip>
			<TooltipTrigger asChild>{container}</TooltipTrigger>
			{/* Centered, the tooltip drifts onto the left panel. */}
			<TooltipContent
				align="start"
				alignOffset={tooltipOffset?.[0] ?? 8}
				side="top"
				sideOffset={tooltipOffset?.[1] ?? 8}
			>
				{tooltipText}
			</TooltipContent>
		</Tooltip>
	);
};
