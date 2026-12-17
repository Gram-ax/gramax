import { cn } from "@core-ui/utils/cn";
import { CHART_COLORS } from "@ui-kit/Chart/colors";
import { TextOverflowTooltip, Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";

interface BarRowProps {
	label: string;
	sub?: string;
	value: string;
	emphasis?: string;
	ratio: number;
	ghost?: number | null;
	accent?: string;
	selected?: boolean;
	dimmed?: boolean;
	tooltip?: ReactNode;
	onClick?: () => void;
}

const clampPercent = (ratio: number) => `${Math.min(100, Math.max(0, ratio * 100))}%`;

const Row = ({ label, sub, value, ratio, emphasis, ghost, selected, dimmed, accent, tooltip }: BarRowProps) => (
	<>
		<span className="flex items-start justify-between gap-3 text-sm">
			<span className={cn("min-w-0", selected && "font-semibold")}>
				{tooltip ? (
					<span className="block min-w-0 break-words">{label}</span>
				) : (
					<TextOverflowTooltip className="min-w-0">{label}</TextOverflowTooltip>
				)}
				{sub && (
					<TextOverflowTooltip className="block text-xs font-normal text-muted">{sub}</TextOverflowTooltip>
				)}
			</span>
			<span className="shrink-0 tabular-nums">
				{emphasis && <b className="mr-1.5 font-semibold">{emphasis}</b>}
				<span className="text-muted">{value}</span>
			</span>
		</span>
		<span className="relative h-2 w-full overflow-hidden rounded-full bg-primary-bg-hover">
			<span
				className={cn("absolute inset-y-0 left-0 rounded-full", dimmed && "opacity-40")}
				style={{
					width: clampPercent(ratio),
					backgroundColor: accent ?? (selected ? CHART_COLORS.strongBlue : CHART_COLORS.blue),
				}}
			/>
			{ghost !== null && ghost !== undefined && (
				<span
					className="absolute inset-y-0 w-0.5 bg-primary-fg opacity-50"
					style={{ left: clampPercent(ghost) }}
				/>
			)}
		</span>
	</>
);

export const BarRow = (props: BarRowProps) => {
	const { onClick, selected, tooltip } = props;
	if (!onClick)
		return (
			<div className="flex flex-col gap-1 px-2 py-1.5">
				<Row {...props} />
			</div>
		);

	const button = (
		<button
			aria-pressed={selected}
			className="flex w-full flex-col gap-1 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-secondary-bg-hover motion-reduce:transition-none"
			onClick={onClick}
			type="button"
		>
			<Row {...props} />
		</button>
	);
	if (!tooltip) return button;
	return (
		<Tooltip>
			<TooltipTrigger asChild>{button}</TooltipTrigger>
			<TooltipContent className="font-sans font-normal">{tooltip}</TooltipContent>
		</Tooltip>
	);
};
