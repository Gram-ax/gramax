import { cn } from "@core-ui/utils/cn";
import type { SortByColumn, SortOrder } from "@ext/enterprise/components/admin/settings/metrics/filters";
import { Icon } from "@ui-kit/Icon";
import { TextLink } from "@ui-kit/TextLink";
import { TextOverflowTooltip, Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";

export const TruncatedText = ({ text, className }: { text: string; className?: string }) => (
	<TextOverflowTooltip className={cn("block", className)} tooltipClassName="max-w-md break-words">
		{text}
	</TextOverflowTooltip>
);

export const TruncatedLink = ({ href, text }: { href: string; text: string }) => (
	<TextLink
		className="block [&&]:text-link [&&]:no-underline [&&]:hover:underline"
		href={href}
		onClick={(e) => e.stopPropagation()}
		rel="noopener noreferrer"
		target="_blank"
	>
		<TruncatedText text={text} />
	</TextLink>
);

interface SortableHeaderProps<T extends string = SortByColumn> {
	label: string;
	columnKey: T;
	currentSortBy: T;
	sortOrder: SortOrder;
	onSortChange: (columnKey: T) => void;
	align?: "left" | "center" | "right";
	tooltip?: string;
}

export const SortableHeader = <T extends string = SortByColumn>({
	label,
	columnKey,
	currentSortBy,
	sortOrder,
	onSortChange,
	tooltip,
	align = "center",
}: SortableHeaderProps<T>) => {
	const isActive = currentSortBy === columnKey;

	const button = (
		<button
			className={cn(
				"w-full cursor-pointer select-none hover:opacity-80",
				align === "left" ? "text-left" : align === "right" ? "text-right" : "text-center",
			)}
			onClick={() => onSortChange(columnKey)}
			type="button"
		>
			{label}
			<Icon
				className={cn("ml-1 inline-block align-text-bottom text-muted", !isActive && "opacity-40")}
				icon={isActive ? (sortOrder === "asc" ? "arrow-up" : "arrow-down") : "arrow-up-down"}
				size="sm"
			/>
		</button>
	);

	if (!tooltip) return button;

	return (
		<Tooltip>
			<TooltipTrigger asChild>{button}</TooltipTrigger>
			<TooltipContent className="font-sans font-normal">
				<p className="max-w-xs">{tooltip}</p>
			</TooltipContent>
		</Tooltip>
	);
};
