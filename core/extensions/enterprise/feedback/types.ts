import type { TextQuote } from "@components/Article/SearchHandler/logic/selectionAnchor";
import type { RatingSettings } from "@ext/enterprise/feedback/logic/articleRating";
import type { JSONContent } from "@tiptap/core";

export type FeedbackArticle = {
	catalog: string;
	article: string;
	title: string;
	file: string;
	catalogTitle: string;
	/** Titles of the sections above the article, as the breadcrumbs show them. */
	titlePath: string[];
	/** Where the portal serves its catalogs: the reports of GES link to the article from it. Sent by the portal alone. */
	portalUrl?: string;
};

export type ArticleRatingState =
	| { kind: "off" }
	| { kind: "guest" }
	| { kind: "ready"; rating: RatingSettings; mine: number | null };

/** `GET rating/get` of GES: how the workspace rates and the reader's own mark of that kind. */
export type GesRating = RatingSettings & { value: number | null; reason: string | null };

export type GesMessage = {
	id: string;
	author: { name: string; color: string };
	text: string;
	quote: TextQuote | null;
	createdAt: string;
	editedAt: string | null;
	canEdit: boolean;
	canDelete: boolean;
};

/** The last mark of a vote or a discussion as processed, stale too: who set it and when; null without a mark. */
export type ProcessedFields = {
	processedAt: string | null;
	processedBy: { name: string } | null;
};

export type GesThread = GesMessage &
	ProcessedFields & {
		deleted: boolean;
		replies: (GesMessage & { replyTo: string | null })[];
		/** Whether someone who edits the catalog marked the discussion as processed; null for a reader who cannot. */
		processed: boolean | null;
	};

export type GesDiscussion = {
	threads: GesThread[];
	me: GesMessage["author"];
	/** Whether the reader marks discussions as processed: the right to edit the catalog, known with no discussion yet. */
	canMark: boolean;
};

export type GesNewComment = { text: string; quote?: TextQuote; parentId?: string; replyTo?: string };

export type DiscussionComment = {
	id: string;
	authorName: string;
	authorKey: string;
	content: JSONContent[];
	quote: TextQuote | null;
	createdAt: string;
	editedAt: string | null;
	canEdit: boolean;
	canDelete: boolean;
	replyTo: { id: string; authorName: string; text: string; deleted: boolean } | null;
};

export type DiscussionThread = ProcessedFields & {
	comment: DiscussionComment & { deleted: boolean };
	replies: DiscussionComment[];
	processed: boolean | null;
};

export type DiscussionReader = { name: string; authorKey: string };

export type ArticleDiscussionState =
	| { kind: "off" }
	| { kind: "guest" }
	| { kind: "ready"; threads: DiscussionThread[]; me: DiscussionReader; canMark: boolean };

export type FeedbackWriteResult = { success: boolean };

export type NewComment = { content: JSONContent[]; quote?: TextQuote; parentId?: string; replyTo?: string };
