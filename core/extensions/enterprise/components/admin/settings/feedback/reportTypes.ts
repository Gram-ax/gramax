import type { MetricsInterval } from "@ext/enterprise/components/admin/settings/metrics/utils";
import type { RatingKind } from "@ext/enterprise/feedback/logic/articleRating";
import type { GesThread, ProcessedFields } from "@ext/enterprise/feedback/types";

export type FeedbackKind = "comments" | "ratings";

export type ReportOptionsList = "catalogs" | "articles" | "authors";

/** Whether a vote or a discussion is marked as processed since it last changed. */
export type ProcessedStatus = "processed" | "unprocessed";

export type DateOrder = "asc" | "desc";

export interface ReportFilters {
	interval: MetricsInterval;
	startDate: string;
	endDate: string;
	search: string;
	catalogs: string[];
	articles: string[];
	authors: string[];
	status: ProcessedStatus | null;
}

/** What both reports and their exports filter by; the rows come by date in the order asked. */
export interface ReportQuery {
	catalog: string[];
	article: string[];
	author: string[];
	search: string;
	status?: ProcessedStatus;
	order: DateOrder;
	from: string;
	to: string;
	cursor?: number;
}

/** `catalog` and `article` are the keys of the links; the titles are what a person reads. */
export interface ReportArticleNames {
	catalog: string;
	catalogTitle: string;
	article: string;
	title: string;
	/** Titles of the sections above the article, root first. */
	titlePath: string[];
	/** The portal the article was last read at; null until a portal sent one GES allows. */
	portalUrl: string | null;
}

/** A row marked as processed; a change after the mark takes it back, the mark itself stays. */
export interface ProcessedRow extends ProcessedFields {
	id: string;
	processed: boolean;
}

/** A row of `GET /reports/ratings`: one reader's vote of one article, in the kind it was given. */
export interface RatingsReportItem extends ReportArticleNames, ProcessedRow {
	author: string;
	mail: string;
	kind: RatingKind;
	value: number;
	/** What the reader said was wrong after a low mark. */
	reason: string | null;
	at: string;
}

/** A row of `GET /reports/comments`: a discussion named by its main comment; `text` is a plain-text excerpt. */
export interface CommentsReportItem extends ReportArticleNames, ProcessedRow {
	author: string;
	mail: string;
	text: string;
	deleted: boolean;
	replies: number;
	lastAt: string;
}

export interface ReportPage<T> {
	items: T[];
	hasMore: boolean;
	nextCursor: number | null;
}

export interface ProcessedChange {
	kind: FeedbackKind;
	ids: string[];
	processed: boolean;
}

export interface ReportExportParams extends Omit<ReportQuery, "cursor"> {
	format: "csv" | "xlsx";
	locale: "en" | "ru";
}

/** `GET /reports/comments/{id}`: the discussion in the shape the portal lists it under the article. */
export interface CommentThread extends ReportArticleNames {
	thread: GesThread;
}

export interface ReportOptionsQuery {
	kind: FeedbackKind;
	search?: string;
	limit?: number;
	cursor?: number;
}

interface ReportOption {
	value: string;
	label: string;
	/** Where the option lives, in titles: the catalog and the sections of an article. */
	hint?: string;
}

export interface ReportOptionsPage {
	items: ReportOption[];
	hasMore: boolean;
	nextCursor: number | null;
}
