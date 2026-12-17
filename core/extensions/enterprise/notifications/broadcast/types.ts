import type { ItemType } from "@core/FileStructue/Item/ItemType";

/** Mirrors `BroadcastGroup` and `BroadcastPreview` of GES (`services/core/Logic/Notifications/Broadcasts/types.ts`). */
export type BroadcastGroup = { id: string; name: string; kind: "ges" | "sso"; hasAccess: boolean };

export type BroadcastCatalog = { name: string; title: string; pathname: string };

export type BroadcastPreview = {
	/** The selected publication as seen by GES. Older servers omit this field. */
	publicationSnapshot?: string;
	articleWarnings?: Record<string, BroadcastArticleWarning>;
	recipients: number;
	/** Older GES versions report only the total. */
	groupsWithoutRecipients?: string[];
	withoutAccess: Record<string, number>;
	usersWithoutAccess?: string[];
};

/**
 * Titles of the articles the main branch does not have yet, which recipients could not open, and of the ones edited
 * after it, which recipients acknowledge as published.
 */
export type BroadcastArticleWarning = "unpublished" | "changed";
export type BroadcastAvailability =
	| { status: "allowed"; mainBranch: string }
	| { status: "wrong-branch"; mainBranch: string }
	| { status: "missing-main-branch" | "unavailable" };
export type BroadcastPreviewResult = BroadcastPreview & {
	unpublished: string[];
	changed: string[];
	articleWarnings: Record<string, BroadcastArticleWarning>;
};

export type SentBroadcast = { id: number; recipients: number };
export type BroadcastStatus = { broadcast: SentBroadcast | null };
export const CONFIRM_RECIPIENTS = 500;
export const BROADCAST_TEXT_LIMITS = { title: 300, body: 5000 } as const;
export type BroadcastConfirmation = { confirmationRequired: true; recipients: number };
export type BroadcastPublicationChanged = { publicationChanged: true; publicationSnapshot: string; recipients: number };
export type BroadcastProblem = { problem: string };
export type BroadcastAccessDenied = { accessDenied: { groups: string[]; users: string[] } };
export type SendBroadcastResult =
	| SentBroadcast
	| BroadcastConfirmation
	| BroadcastPublicationChanged
	| BroadcastAccessDenied
	| BroadcastProblem;

/** An article of the catalog the sender can add: `refPath` is how the editor knows it. */
export type BroadcastArticleOption = { refPath: string; title: string; type?: ItemType; breadcrumb?: string[] };

export type BroadcastArticle = { path: string; title: string; version: string };

export type BroadcastRequest = {
	catalogName: string;
	groups: string[];
	users?: string[];
	articles: string[];
};

export type SendBroadcastRequest = BroadcastRequest & {
	operationId: string;
	publicationSnapshot?: string;
	confirmedRecipients?: number;
	title: string;
	body: string;
	/** ISO date-time. */
};

export type BroadcastDraft = {
	resourceId: string;
	mainBranch: string;
	catalogTitle?: string;
	groups: string[];
	users?: string[];
	articles: BroadcastArticle[];
	title?: string;
	body?: string;
};
