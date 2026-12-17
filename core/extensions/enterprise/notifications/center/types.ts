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

export type NotificationMessage = { key: string; values: Record<string, string | number> };
export type NotificationTemplates = {
	title?: NotificationMessage;
	text?: NotificationMessage;
	textParts?: NotificationMessage[];
};

export type NotificationItem = {
	publisherKind?: string;
	templates?: NotificationTemplates;
	target?: { kind: string; href: string; params?: Record<string, string> };
	showPopup?: boolean;
	id: number;
	/** Commit-ordered arrival shared by all recipients of an event. */
	deliveryRevision?: number;
	reminderId?: string;
	type: string;
	category: "content" | "comments" | "learning" | "review";
	title: string;
	text?: string;
	objectsCount: number;
	actor?: string;
	catalogTitle?: string;
	resourceId?: string;
	branch?: string;
	publishedCommit?: string;
	publishedArticles?: { path: string; title: string; version?: string }[];
	scope?: "section" | "catalog";
	path?: string;
	anchor?: string;
	deleted?: boolean;
	articleUrl?: string;
	preview?: string;
	reason: NotificationReason;
	moreReasons: NotificationReason[];
	requirement: "read" | "ack" | "test";
	/** Older servers can return "overdue"; the center treats it as pending. */
	requirementState?: "pending" | "done" | "overdue" | "lifted_no_access" | "revoked" | "failed";
	requirementDoneAt?: string;
	unread: boolean;
	createdAt: string;
};

export type NotificationsSummary = {
	unread: number;
	actionRequired: number;
	unreadObjects: string[];
	latestUnreadId: number | null;
	latestDeliveryRevision?: number;
	latestReminderId?: string;
};

export type NotificationsTab = "unread" | "all";

/** `action` is the action block: everything waiting for the user, without filters or pages. */
export type HistoryTab = NotificationsTab | "action" | "reminders" | "arrivals" | "deliveries";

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
	| { kind: "article" | "catalog"; pathname: string }
	| { kind: "checkout"; catalogName: string; articlePath: string; currentBranch: string; branch: string }
	| { kind: "catalogNotLoaded"; catalogName: string }
	| { kind: "notFound"; pathname: string }
	| { kind: "noAccess" };
