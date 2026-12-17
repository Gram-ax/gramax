import {
	groupByPeriod,
	groupIntoStacks,
	type NotificationStack,
	type NotificationsGrouping,
	type NotificationsPeriod,
} from "@ext/enterprise/notifications/center/logic/notificationCenterLogic";
import { descriptionOf, headingOf } from "@ext/enterprise/notifications/center/logic/notificationTexts";
import type { NotificationItem } from "@ext/enterprise/notifications/center/types";

export type NotificationListRow =
	| { key: string; type: "heading"; period: NotificationsPeriod }
	| { key: string; type: "notification"; item: NotificationItem }
	| { key: string; type: "stack"; stack: NotificationStack; expanded: boolean; stackKey: string }
	| { key: string; type: "stack-item"; item: NotificationItem; last: boolean };

export const notificationListRows = (
	items: NotificationItem[],
	grouping: NotificationsGrouping,
	expanded: ReadonlySet<string>,
	now: Date,
	query = "",
): NotificationListRow[] => {
	const matches = (item: NotificationItem) =>
		headingOf(item).toLowerCase().includes(query) || descriptionOf(item)?.toLowerCase().includes(query);
	const history = query ? items.filter(matches) : items;
	const rows: NotificationListRow[] = [];
	for (const { period, items: periodItems } of groupByPeriod(history, now)) {
		rows.push({ key: `period:${period}`, type: "heading", period });
		if (grouping === "none") {
			rows.push(
				...periodItems.map(
					(item): NotificationListRow => ({ key: `notification:${item.id}`, type: "notification", item }),
				),
			);
			continue;
		}
		for (const stack of groupIntoStacks(periodItems, grouping)) {
			const stackKey = `${grouping}:${period}:${stack.key}`;
			const open = stack.items.length > 1 && expanded.has(stackKey);
			rows.push({ key: stackKey, type: "stack", stack, expanded: open, stackKey });
			if (open)
				stack.items.slice(1).forEach((item, index) =>
					rows.push({
						key: `notification:${item.id}`,
						type: "stack-item",
						item,
						last: index === stack.items.length - 2,
					}),
				);
		}
	}
	return rows;
};
