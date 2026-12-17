export const databaseNotConfigured = "database-not-configured" as const;

export const notificationChannels = ["app", "app-and-mail", "mail"] as const;
export type NotificationChannel = (typeof notificationChannels)[number];

export const isNotificationChannel = (value: unknown): value is NotificationChannel =>
	notificationChannels.some((channel) => channel === value);

export type WorkspaceNotificationSettings = {
	defaultChannel: NotificationChannel;
	mailConfigured?: boolean;
};

export type PersonalSubscriptionChannels = {
	defaultChannel: NotificationChannel;
	channelOverride: NotificationChannel | null;
	mailConfigured: boolean;
	channel: NotificationChannel;
	subscriptions: {
		id: string;
		resourceId: string;
		catalogTitle?: string;
		ancestors?: string[];
		path: string;
		title: string;
		nodeKind: "catalog" | "section" | "article";
		source: "self" | "assigned" | "legacy";
		assignedBy?: string;
		group?: string;
		canEdit: boolean;
		includeComments?: boolean;
	}[];
};

export type RestoreSubscriptionItem = {
	resourceId: string;
	path: string;
	title: string;
	nodeKind: "catalog" | "section" | "article";
	includeComments?: boolean;
};

export type SubscriptionChannelChange =
	| { channel: NotificationChannel | null }
	| { id: string; subscribed: false }
	| { ids: string[]; subscribed: false }
	| { restore: RestoreSubscriptionItem[] };
