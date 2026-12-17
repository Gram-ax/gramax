import type {
	NotificationItem,
	NotificationsFilters,
	NotificationsSummary,
} from "@ext/enterprise/notifications/center/types";

/** GES returns at most this many `unreadObjects`: a full list may miss the opened article. */
export const UNREAD_OBJECTS_LIMIT = 500;

export const MAX_SHOWN_COUNT = 99;

export const formatNotificationsCount = (count: number): string => {
	if (count <= 0) return "";
	return count > MAX_SHOWN_COUNT ? `${MAX_SHOWN_COUNT}+` : String(count);
};

export const badgeCount = (summary: NotificationsSummary | null): number => (summary ? summary.unread : 0);

export const hasFilters = ({ from, to, actors, catalogs }: NotificationsFilters): boolean =>
	!!(from || to || actors || catalogs);

export const filtersFindNothing = ({ actors, catalogs }: NotificationsFilters): boolean =>
	actors?.length === 0 || catalogs?.length === 0;

export const hasNotificationLocation = (item: NotificationItem): boolean =>
	!!item.resourceId && (!!item.path || item.scope === "catalog");

export const hasMissingArticleLink = (item: NotificationItem): boolean =>
	(item.type === "broadcast" || !!item.deleted) && !(item.resourceId && item.path) && !item.articleUrl;

/** A portal can hide one article in a broadcast while its other articles remain readable. */
export const notificationAccessKey = (item: NotificationItem, path = item.path): string =>
	(item.publishedArticles?.length ?? 0) > 1 && path ? `${item.id}:${path}` : String(item.id);

export const needsAttention = (item: NotificationItem): boolean => item.unread;

// GES stores the path from the repository root; `ref.path` starts with the catalog folder.
export const repositoryPath = (refPath: string, basePath: string | null, catalogName: string): string => {
	const folder = `${basePath || catalogName}/`;
	return refPath.startsWith(folder) ? refPath.slice(folder.length) : refPath;
};

// The client knows only the repository name: a namesake in another group costs one request that reads nothing.
export const mayHaveUnread = (summary: NotificationsSummary, repositoryName: string, repoPath: string): boolean => {
	if (summary.unreadObjects.length >= UNREAD_OBJECTS_LIMIT) return true;
	const key = `${repositoryName}:${repoPath}`;
	return summary.unreadObjects.some((object) => object === key || object.endsWith(`/${key}`));
};

export const opensPopup = (item: Pick<NotificationItem, "category" | "showPopup">): boolean =>
	item.showPopup !== false && item.category !== "comments";

export const deliveryPosition = (item: Pick<NotificationItem, "id" | "deliveryRevision">) =>
	item.deliveryRevision ?? item.id;

export const freshItems = (items: NotificationItem[], lastDeliveryPosition: number): NotificationItem[] =>
	items.filter((item) => item.unread && deliveryPosition(item) > lastDeliveryPosition);

export type NotificationsPeriod = "today" | "yesterday" | "last-7-days" | "last-30-days" | "older";

const dayStart = (date: Date): number => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

const periodOf = (createdAt: string, now: Date): NotificationsPeriod => {
	const days = Math.round((dayStart(now) - dayStart(new Date(createdAt))) / 86_400_000);
	if (days <= 0) return "today";
	if (days === 1) return "yesterday";
	if (days < 7) return "last-7-days";
	if (days < 30) return "last-30-days";
	return "older";
};

export const groupByPeriod = (
	items: NotificationItem[],
	now: Date,
): { period: NotificationsPeriod; items: NotificationItem[] }[] => {
	const groups: { period: NotificationsPeriod; items: NotificationItem[] }[] = [];
	for (const item of items) {
		const period = periodOf(item.createdAt, now);
		const last = groups[groups.length - 1];
		if (last?.period === period) last.items.push(item);
		else groups.push({ period, items: [item] });
	}
	return groups;
};

export type NotificationsGrouping = "none" | "catalog" | "actor";

export type NotificationStack = { key: string; title: string; items: NotificationItem[] };

const stackKeyOf = (item: NotificationItem, by: Exclude<NotificationsGrouping, "none">): string | undefined =>
	by === "catalog" ? item.resourceId : item.actor;

export const groupIntoStacks = (
	items: NotificationItem[],
	by: Exclude<NotificationsGrouping, "none">,
): NotificationStack[] => {
	const byKey = new Map<string, NotificationStack>();
	const stacks: NotificationStack[] = [];
	for (const item of items) {
		const key = stackKeyOf(item, by);
		const known = key && byKey.get(key);
		if (known) {
			known.items.push(item);
			continue;
		}
		const stack = {
			key: key ?? `item:${item.id}`,
			title: by === "catalog" ? (item.catalogTitle ?? key ?? "") : (key ?? ""),
			items: [item],
		};
		if (key) byKey.set(key, stack);
		stacks.push(stack);
	}
	return stacks;
};
