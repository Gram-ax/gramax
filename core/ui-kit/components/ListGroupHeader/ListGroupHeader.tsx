import { cn } from "@core-ui/utils/cn";
import { Icon } from "@ui-kit/Icon";
import { ListCounter } from "@ui-kit/ListCounter";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { type ButtonHTMLAttributes, forwardRef } from "react";

export interface ListGroupHeaderProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onToggle" | "children"> {
	label: string;
	open: boolean;
	onToggle: () => void;
	count: number;
	unreadCount?: number;
}

export const ListGroupHeader = forwardRef<HTMLButtonElement, ListGroupHeaderProps>(
	({ label, open, onToggle, count, unreadCount, className, ...props }, ref) => (
		<button
			aria-expanded={open}
			className={cn(
				"flex w-full cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-transparent px-2 py-2 uppercase hover:bg-secondary-border",
				className,
			)}
			onClick={onToggle}
			ref={ref}
			type="button"
			{...props}
		>
			<TextOverflowTooltip className="truncate text-xs font-medium text-[var(--color-merge-request-text)]">
				{label}
			</TextOverflowTooltip>
			<ListCounter count={count} unreadCount={unreadCount} />
			<Icon
				className={cn("ml-auto shrink-0 transition-transform duration-150", { "rotate-90": open })}
				icon="chevron-right"
			/>
		</button>
	),
);

ListGroupHeader.displayName = "ListGroupHeader";
