import { cn } from "@core-ui/utils/cn";
import { ToggleGroup, ToggleGroupItem } from "@ui-kit/ToggleGroup";

type LegendItem = { key: string; name: string; color: string };

interface SeriesLegendProps {
	items: LegendItem[];
	hidden: ReadonlySet<string>;
	onToggle: (key: string) => void;
}

export const SeriesLegend = ({ items, hidden, onToggle }: SeriesLegendProps) => {
	const activeKeys = items.filter((item) => !hidden.has(item.key)).map((item) => item.key);
	return (
		<ToggleGroup
			className="flex-wrap justify-center gap-1.5"
			onValueChange={(next) => {
				const nextSet = new Set(next);
				for (const item of items) {
					const wasActive = !hidden.has(item.key);
					const isActive = nextSet.has(item.key);
					if (wasActive !== isActive) onToggle(item.key);
				}
			}}
			type="multiple"
			value={activeKeys}
		>
			{items.map((item) => {
				const isActive = !hidden.has(item.key);
				return (
					<ToggleGroupItem
						className={cn(
							"h-7 gap-1.5 rounded-md border border-secondary-border px-2 text-xs font-normal transition-none",
							!isActive && "text-muted",
						)}
						key={item.key}
						style={
							isActive
								? {
										borderColor: `color-mix(in srgb, ${item.color} 70%, transparent)`,
										backgroundColor: `color-mix(in srgb, ${item.color} 12%, transparent)`,
									}
								: undefined
						}
						value={item.key}
					>
						<span
							aria-hidden
							className="h-2 w-2 flex-shrink-0 rounded-full"
							style={{
								backgroundColor: isActive ? item.color : "transparent",
								boxShadow: `inset 0 0 0 1.5px ${item.color}`,
							}}
						/>
						{item.name}
					</ToggleGroupItem>
				);
			})}
		</ToggleGroup>
	);
};
