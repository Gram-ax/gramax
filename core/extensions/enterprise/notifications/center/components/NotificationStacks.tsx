import { cn } from "@core-ui/utils/cn";
import {
	groupIntoStacks,
	type NotificationStack,
	type NotificationsGrouping,
	needsAttention,
} from "@ext/enterprise/notifications/center/logic/notificationCenterLogic";
import type { NotificationItem } from "@ext/enterprise/notifications/center/types";
import { Collapsible, CollapsibleContent } from "@ui-kit/Collapsible";
import { Icon } from "@ui-kit/Icon";
import { ListCounter } from "@ui-kit/ListCounter";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { type ReactNode, useState } from "react";

export type RenderCard = (item: NotificationItem, options?: { onExpand?: () => void; title?: string }) => ReactNode;

interface NotificationStacksProps {
	items: NotificationItem[];
	by: Exclude<NotificationsGrouping, "none">;
	card: RenderCard;
}

const NotificationStacks = ({ items, by, card }: NotificationStacksProps) => {
	const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
	const toggle = (key: string) =>
		setExpanded((current) => {
			const next = new Set(current);
			if (!next.delete(key)) next.add(key);
			return next;
		});

	return groupIntoStacks(items, by).map((stack) => (
		<Stack
			card={card}
			expanded={expanded.has(stack.key)}
			key={stack.key}
			onToggle={() => toggle(stack.key)}
			stack={stack}
		/>
	));
};

interface StackProps {
	stack: NotificationStack;
	expanded: boolean;
	onToggle: () => void;
	card: RenderCard;
	virtualized?: boolean;
}

const STACK_CARD = "rounded-lg border border-secondary-border bg-secondary-bg shadow-xs";

const Stack = ({ stack, expanded, onToggle, card, virtualized = false }: StackProps) => {
	const [newest, ...older] = stack.items;
	if (!older.length)
		return (
			<div className={cn(STACK_CARD, "mx-1 mb-1.5")} data-testid="notification-stack">
				{card(newest, { title: stack.title })}
			</div>
		);

	return (
		<div
			className={cn(
				"relative mx-1 mb-1.5 transition-[padding] duration-200",
				!expanded && "pb-3",
				virtualized && expanded && "mb-0",
			)}
			data-testid="notification-stack"
		>
			<div
				className={cn(
					STACK_CARD,
					"relative z-10",
					virtualized && expanded && "rounded-b-none border-b-0 shadow-none",
				)}
			>
				<div className={cn("rounded-lg transition-colors", !expanded && "hover:bg-secondary-bg-hover")}>
					<StackHeader
						count={stack.items.length}
						expanded={expanded}
						onToggle={onToggle}
						title={stack.title}
						unread={stack.items.filter(needsAttention).length}
					/>
					{card(newest, { onExpand: expanded ? undefined : onToggle })}
				</div>
				{!virtualized && (
					<Collapsible open={expanded}>
						<CollapsibleContent>{older.map((item) => card(item))}</CollapsibleContent>
					</Collapsible>
				)}
			</div>
			{!expanded && (
				<>
					<div className={cn(STACK_CARD, "absolute inset-x-2 bottom-1.5 z-[1] h-8 opacity-90")} />
					{older.length > 1 && (
						<div className={cn(STACK_CARD, "absolute inset-x-4 bottom-0 h-8 opacity-70")} />
					)}
				</>
			)}
		</div>
	);
};

interface StackHeaderProps {
	title: string;
	count: number;
	unread: number;
	expanded: boolean;
	onToggle: () => void;
}

const StackHeader = ({ title, count, unread, expanded, onToggle }: StackHeaderProps) => (
	<button
		aria-expanded={expanded}
		className="flex w-full cursor-pointer items-center gap-1.5 rounded-t-lg border-0 bg-transparent px-3 pt-2 text-secondary-fg hover:text-primary-fg"
		onClick={onToggle}
		type="button"
	>
		<TextOverflowTooltip className="min-w-0 text-xs font-medium">{title}</TextOverflowTooltip>
		<ListCounter className="ml-auto" count={count} unreadCount={unread} />
		<Icon
			className={cn("shrink-0 transition-transform duration-150", expanded && "rotate-90")}
			icon="chevron-right"
		/>
	</button>
);

export default NotificationStacks;

export { Stack as NotificationStackCard };
