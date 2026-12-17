import { cn } from "@core-ui/utils/cn";
import type { ChartValueField } from "@ext/enterprise/components/admin/settings/metrics/components/chart/configs/MetricsChartConfig.interface";
import { Icon } from "@ui-kit/Icon";
import { ToggleGroup, ToggleGroupItem } from "@ui-kit/ToggleGroup";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";

interface MetricsChartLegendProps<TField extends string> {
	fields: ChartValueField<TField>[];
	colors: Record<TField, string>;
	activeFields: TField[];
	onActiveFieldsChange: (fields: TField[]) => void;
	totals?: Partial<Record<TField, string>>;
}

/** Names the lines of a chart, says what each one came to, and turns a line on or off by a click on its name. */
const MetricsChartLegend = <TField extends string>({
	fields,
	colors,
	activeFields,
	onActiveFieldsChange,
	totals,
}: MetricsChartLegendProps<TField>) => (
	<ToggleGroup
		className="mt-3 flex-wrap justify-center gap-1.5"
		onValueChange={(value: string[]) => onActiveFieldsChange(value as TField[])}
		type="multiple"
		value={activeFields}
	>
		{fields.map((field) => {
			const isActive = activeFields.includes(field.name);
			const color = colors[field.name];
			return (
				<ToggleGroupItem
					className={cn(
						"h-7 gap-1.5 rounded-md border border-secondary-border px-2 text-xs font-normal transition-none",
						!isActive && "text-muted",
					)}
					key={field.name}
					style={
						isActive
							? {
									borderColor: `color-mix(in srgb, ${color} 70%, transparent)`,
									backgroundColor: `color-mix(in srgb, ${color} 12%, transparent)`,
								}
							: undefined
					}
					value={field.name}
				>
					<span
						className="h-2 w-2 flex-shrink-0 rounded-full"
						style={{
							backgroundColor: isActive ? color : "transparent",
							boxShadow: `inset 0 0 0 1.5px ${color}`,
						}}
					/>
					{field.title}
					{field.hint && (
						<Tooltip>
							<TooltipTrigger asChild>
								<span className="flex-shrink-0 text-muted" onClick={(e) => e.stopPropagation()}>
									<Icon icon="help-circle" size="sm" />
								</span>
							</TooltipTrigger>
							<TooltipContent className="font-sans font-normal">
								<p className="max-w-xs">{field.hint}</p>
							</TooltipContent>
						</Tooltip>
					)}
					{totals?.[field.name] && <span className="font-semibold tabular-nums">{totals[field.name]}</span>}
				</ToggleGroupItem>
			);
		})}
	</ToggleGroup>
);

export default MetricsChartLegend;
