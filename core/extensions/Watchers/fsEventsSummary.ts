import type { ClassifiedFsEvent, IgnoreReason } from "@ext/Watchers/classifyFsEvent";
import type { Attributes } from "@opentelemetry/api";

export const MAX_SAMPLES = 5;
export const MAX_LISTED = 20;

/** What one catalog did with its share of a batch. */
export type CatalogEventsSummary = {
	basePath: string;
	/** Repository state that made the catalog skip the batch. */
	skipped: string | null;
	rescan: number;
	structural: number;
	patch: number;
	ignored: Record<IgnoreReason, number>;
	outsideCatalogSamples: string[];
	navChanged: boolean;
	changedArticles: number;
	updated: boolean;
};

export const createCatalogEventsSummary = (basePath: string): CatalogEventsSummary => ({
	basePath,
	skipped: null,
	rescan: 0,
	structural: 0,
	patch: 0,
	ignored: { "outside-catalog": 0, "self-write": 0, "not-an-article": 0 },
	outsideCatalogSamples: [],
	navChanged: false,
	changedArticles: 0,
	updated: false,
});

export const countClassification = (
	summary: CatalogEventsSummary,
	relPath: string,
	outcome: ClassifiedFsEvent | { type: "rescan" },
): void => {
	if (outcome.type !== "ignore") {
		summary[outcome.type] += 1;
		return;
	}
	summary.ignored[outcome.reason] += 1;
	if (outcome.reason === "outside-catalog" && summary.outsideCatalogSamples.length < MAX_SAMPLES)
		summary.outsideCatalogSamples.push(relPath);
};

export const catalogSummaryAttributes = (summary: CatalogEventsSummary): Attributes => ({
	basePath: summary.basePath,
	skipped: summary.skipped ?? "",
	rescan: summary.rescan,
	structural: summary.structural,
	patch: summary.patch,
	"ignored.outsideCatalog": summary.ignored["outside-catalog"],
	"ignored.selfWrite": summary.ignored["self-write"],
	"ignored.notAnArticle": summary.ignored["not-an-article"],
	outsideCatalogSamples: summary.outsideCatalogSamples,
	navChanged: summary.navChanged,
	changedArticles: summary.changedArticles,
	updated: summary.updated,
});

/** How a batch split between catalogs; `unowned` are events no catalog's base path covers. */
export type GroupingSummary = {
	received: number;
	unique: number;
	catalogs: number;
	gitInternal: number;
	unowned: string[];
};

export const groupingAttributes = (summary: GroupingSummary): Attributes => ({
	received: summary.received,
	deduped: summary.received - summary.unique,
	catalogs: summary.catalogs,
	gitInternal: summary.gitInternal,
	unowned: summary.unowned.length,
	unownedSamples: summary.unowned.slice(0, MAX_SAMPLES),
});
