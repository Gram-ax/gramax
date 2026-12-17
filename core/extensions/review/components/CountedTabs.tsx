import { ListCounter } from "@ui-kit/ListCounter";
import { Tabs, TabsList, TabsTrigger } from "@ui-kit/Tabs";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";

interface CountedTab<T extends string> {
	value: T;
	label: string;
	count: number;
}

interface CountedTabsProps<T extends string> {
	value: T;
	onChange: (value: T) => void;
	tabs: [CountedTab<T>, CountedTab<T>];
	className?: string;
}

/** Two halves of a panel's list, each with its number: the review comments of the catalog or of the article, the
 * readers' discussions still to process or all of them. */
export const CountedTabs = <T extends string>({ value, onChange, tabs, className }: CountedTabsProps<T>) => (
	<Tabs className={className} onValueChange={(next) => onChange(next as T)} value={value}>
		<TabsList className="grid w-full grid-cols-2 p-0.5 !h-auto">
			{tabs.map((tab) => (
				<TabsTrigger className="h-7 min-w-0 gap-1 py-1 text-sm" key={tab.value} value={tab.value}>
					<TextOverflowTooltip className="min-w-0">{tab.label}</TextOverflowTooltip>
					<ListCounter className="ml-0 text-muted" count={tab.count} indicator={false} />
				</TabsTrigger>
			))}
		</TabsList>
	</Tabs>
);
