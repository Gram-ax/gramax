/** Mirrors `NotificationItem` of GES (`services/core/Logic/Notifications/types.ts`). */
export type NotificationReason =
	| "addressee"
	| "mentioned"
	| "participant"
	| "author"
	| "reviewer"
	| "owner"
	| "article_subscription"
	| "section_subscription"
	| "catalog_subscription"
	| "branch_subscription";

export type NotificationItem = {
	id: number;
	type: string;
	category: "content" | "comments" | "learning" | "review";
	title: string;
	objectsCount: number;
	actor?: string;
	catalogTitle?: string;
	resourceId?: string;
	branch?: string;
	path?: string;
	anchor?: string;
	deleted?: boolean;
	articleUrl?: string;
	reason: NotificationReason;
	moreReasons: NotificationReason[];
	requirement: "read" | "ack" | "test";
	requirementState?: "pending" | "done" | "overdue" | "lifted_no_access" | "revoked" | "failed";
	dueAt?: string;
	groupKey: string;
	unread: boolean;
	createdAt: string;
};

export type NotificationsSummary = {
	unread: number;
	actionRequired: number;
	unreadObjects: string[];
	latestUnreadId: number | null;
};

export type NotificationsTab = "unread" | "all";

/** A list keeps every value when absent and nothing when empty. */
export type NotificationsFilters = { from?: string; to?: string; actors?: string[]; catalogs?: string[] };

export type NotificationActor = { mail: string; name: string };

export type NotificationCatalog = { resourceId: string; title: string };

export type NotificationsFilterOptions = { actors: NotificationActor[]; catalogs: NotificationCatalog[] };

export type NotificationsPage = {
	items: NotificationItem[];
	nextCursor: string | null;
};

export type NotificationTarget =
	| { kind: "article"; pathname: string }
	| { kind: "catalogNotLoaded"; catalogName: string }
	| { kind: "deleted" }
	| { kind: "noAccess" };
