import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { Tooltip as RechartsTooltip } from "recharts";
import type { Payload } from "recharts/types/component/DefaultTooltipContent";
import { useChart } from "./ChartContext";

export const ChartTooltip = RechartsTooltip;

interface ChartTooltipContentProps {
	active?: boolean;
	label?: string;
	payload?: Payload<number, string>[];
	compareItems?: (a: Payload<number, string>, b: Payload<number, string>) => number;
	summary?: (row: Payload<number, string>["payload"]) => { label: string; value: string };
}

const Row = ({ color, label, value }: { color?: string; label: React.ReactNode; value: string }) => (
	<div className="flex items-center gap-2">
		{color && <span className="h-2 w-2 flex-shrink-0 rounded-full" style={{ backgroundColor: color }} />}
		<span className="flex-1 text-muted">{label}</span>
		<span className="font-semibold tabular-nums">{value}</span>
	</div>
);

/** What recharts draws inside `ChartTooltip`: fills `active`, `label` and `payload` in by itself. */
export const ChartTooltipContent = ({ active, label, payload, compareItems, summary }: ChartTooltipContentProps) => {
	const config = useChart();
	if (!active || !payload?.length) return null;

	const items = compareItems ? [...payload].sort(compareItems) : payload;
	const total = summary?.(payload[0].payload);

	// The kit's tooltip on a point recharts moves: portaled, so the mask of a scrolling window does not cancel its blur.
	return (
		<Tooltip open>
			<TooltipTrigger asChild>
				<span className="block h-px w-px" />
			</TooltipTrigger>
			<TooltipContent
				className="pointer-events-none grid min-w-44 gap-1"
				side="right"
				updatePositionStrategy="always"
			>
				<div className="font-semibold">{label}</div>
				{items.map((item) => {
					const { label: itemLabel, color, formatValue } = config[item.dataKey as string];
					return (
						<Row
							color={color}
							key={item.dataKey as string}
							label={itemLabel}
							value={formatValue ? formatValue(item.value) : item.value.toLocaleString()}
						/>
					);
				})}
				{total && <Row label={total.label} value={total.value} />}
			</TooltipContent>
		</Tooltip>
	);
};
