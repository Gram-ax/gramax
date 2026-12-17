import { CHART_COLORS } from "@ui-kit/Chart/colors";
import { TextOverflowTooltip, Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { type PlotLayout, plotBounds } from "../../chart/QuizPlot";
import { formatInt } from "../../format";

type DistributionBucket = {
	key: string;
	label: string;
	value: number;
	tooltip?: string;
	highlight?: boolean;
	selected?: boolean;
	onClick?: () => void;
};

const VALUES_UP_TO = 12;
const LABELS_FIT = 10;
export const DISTRIBUTION_HEIGHT = 114;

const colorOf = (column: DistributionBucket) =>
	column.highlight ? CHART_COLORS.green : column.selected ? CHART_COLORS.strongBlue : CHART_COLORS.blue;

export const distributionBars = (columns: DistributionBucket[]) => {
	const anySelected = columns.some((column) => column.selected);
	return columns.map((column) => ({
		key: column.key,
		value: column.value,
		color: colorOf(column) + (anySelected && !column.selected ? "66" : ""),
	}));
};

export function DistributionLabels({ columns, layout }: { columns: DistributionBucket[]; layout: PlotLayout }) {
	const labelEvery = Math.max(1, Math.ceil(columns.length / LABELS_FIT));
	return columns.map((column, index) => {
		const { from, to } = plotBounds(layout, index);
		return (
			<div
				className="absolute inset-y-0 flex flex-col text-center"
				key={column.key}
				style={{ left: from, width: to - from }}
			>
				{columns.length <= VALUES_UP_TO && (
					<span className="pointer-events-none text-xs tabular-nums text-muted">
						{formatInt(column.value)}
					</span>
				)}
				<ColumnTarget column={column} top={layout.margin.top} />
				{index % labelEvery === 0 && (
					<span className="absolute top-full w-full text-xs text-muted">
						<TextOverflowTooltip className="align-top">{column.label}</TextOverflowTooltip>
					</span>
				)}
			</div>
		);
	});
}

function ColumnTarget({ column, top }: { column: DistributionBucket; top: number }) {
	const className =
		"absolute inset-x-0 bottom-0 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-primary-border";
	const target = column.onClick ? (
		<button
			aria-label={column.tooltip ?? `${column.label}: ${formatInt(column.value)}`}
			aria-pressed={Boolean(column.selected)}
			className={`${className} cursor-pointer`}
			onClick={column.onClick}
			style={{ top }}
			type="button"
		/>
	) : (
		<span className={className} style={{ top }} />
	);
	return column.tooltip ? (
		<Tooltip>
			<TooltipTrigger asChild>{target}</TooltipTrigger>
			<TooltipContent className="font-sans font-normal">{column.tooltip}</TooltipContent>
		</Tooltip>
	) : (
		target
	);
}
