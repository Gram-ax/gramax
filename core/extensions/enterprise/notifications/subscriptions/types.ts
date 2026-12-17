export type {
	NotificationChannel,
	PersonalSubscriptionChannels,
	RestoreSubscriptionItem,
	SubscriptionChannelChange,
	WorkspaceNotificationSettings,
} from "../../logic/NotificationChannels";
export { databaseNotConfigured } from "../../logic/NotificationChannels";

export type Subscriber = {
	kind: "user" | "group";
	value: string;
	name: string;
	members?: number;
	withoutAccess?: number;
	isSelf?: boolean;
};
export type SubscriptionTarget = {
	resourceId: string;
	path: string;
	nodeKind: "catalog" | "section" | "article";
	title: string;
};
export type SubscriptionState = {
	mainBranch: string | null;
	legacyImported: boolean;
	enabled: boolean;
	includeComments: boolean;
	mailConfigured?: boolean;
	via: { title: string; path: string; refPath?: string; kind: "catalog" | "section" | "group" }[];
	subscribers: Subscriber[];
	canManage: boolean;
	canManageGroups?: boolean;
};
export type SubscriptionSettings = SubscriptionState & {
	target: SubscriptionTarget;
	hasChildren: boolean;
	mainBranch: string | null;
	currentBranch: string | null;
};
export type SubscriptionSelection = Pick<SubscriptionState, "enabled" | "includeComments"> & {
	/** Save sends only new assignments. Preview uses the complete selection. */
	subscribers?: Subscriber[];
	removeSubscribers?: Subscriber[];
};
export type SubscriberCandidate = Subscriber & { hasAccess: boolean };
