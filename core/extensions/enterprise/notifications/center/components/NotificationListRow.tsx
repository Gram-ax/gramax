import { cn } from "@core-ui/utils/cn";
import NotificationCard from "@ext/enterprise/notifications/center/components/NotificationCard";
import { NotificationStackCard } from "@ext/enterprise/notifications/center/components/NotificationStacks";
import type { NotificationListRow as ListRow } from "@ext/enterprise/notifications/center/logic/notificationListRows";
import type { NotificationItem } from "@ext/enterprise/notifications/center/types";
import t from "@ext/localization/locale/translate";

type RowProps = { row: ListRow; onOpen: (item: NotificationItem) => void; onToggle: (key: string) => void };

export const NotificationListRow = ({ row, onOpen, onToggle }: RowProps) => {
	if (row.type === "heading")
		return (
			<div className="px-3 pt-3 pb-1 text-xs font-medium uppercase text-muted">
				{t(`notifications.center.periods.${row.period}`)}
			</div>
		);
	if (row.type === "notification") return <NotificationCard item={row.item} onOpen={onOpen} />;
	if (row.type === "stack-item")
		return (
			<div
				className={cn(
					"mx-1 border-x border-secondary-border bg-secondary-bg",
					row.last && "mb-1.5 rounded-b-lg border-b shadow-xs",
				)}
			>
				<NotificationCard item={row.item} onOpen={onOpen} />
			</div>
		);
	const toggle = () => onToggle(row.stackKey);
	return (
		<NotificationStackCard
			card={(item, options) => <NotificationCard item={item} onOpen={onOpen} {...options} />}
			expanded={row.expanded}
			onToggle={toggle}
			stack={row.stack}
			virtualized
		/>
	);
};
