import type { StaticSiteState } from "@ext/enterprise-cloud/GesCloudApi";
import type { TranslationKey } from "@ext/localization/locale/translate";
import { levelOfScope } from "./webPublishScope";

type WebPublishView =
	| { status: "unpublished" }
	| { status: "publishing" }
	| { status: "cancelling" }
	| { status: "unpublishing" }
	| { status: "published"; url: string };

export interface WebPublishFailure {
	messageKey: TranslationKey;
	/** Why it failed, when that is something the user can act on. */
	reasonKey: TranslationKey | null;
	finishedAt: string;
	/** The flag is saved and the site still serves the old marker: only the same request again applies it. */
	retriesSearchIndexing: boolean;
}

export const webPublishViewOf = (site: StaticSiteState | null): WebPublishView => {
	if (site?.activeBuild?.kind === "build")
		return { status: site.activeBuild.cancelRequested ? "cancelling" : "publishing" };
	if (site?.activeBuild?.kind === "unpublish") return { status: "unpublishing" };
	return site?.url ? { status: "published", url: site.url } : { status: "unpublished" };
};

/** The line under a site in the list: a failure, else a job under way, else whether search engines show it. */
export const otherSiteNoteOf = (site: StaticSiteState): { key: TranslationKey; isFailure: boolean } => {
	const failure = webPublishFailureOf(site);
	if (failure) return { key: failure.messageKey, isFailure: true };
	const view = webPublishViewOf(site);
	if (view.status !== "published")
		return { key: `catalog.share.web-publish.status.${view.status}`, isFailure: false };
	return {
		key: site.searchIndexing
			? "catalog.share.web-publish.search-engines-shown"
			: "catalog.share.web-publish.search-engines-hidden",
		isFailure: false,
	};
};

/** The last job of the site, when it failed and no other one has been started since. */
export const webPublishFailureOf = (site: StaticSiteState | null): WebPublishFailure | null => {
	if (!site?.lastFailure || site.activeBuild) return null;
	const { kind, errorCode, finishedAt } = site.lastFailure;
	if (kind === "unpublish")
		return {
			messageKey: "catalog.share.web-publish.failure.unpublish",
			reasonKey: null,
			finishedAt,
			retriesSearchIndexing: false,
		};
	if (kind === "indexing")
		return {
			messageKey: "catalog.share.web-publish.failure.search-indexing",
			reasonKey: null,
			finishedAt,
			retriesSearchIndexing: true,
		};

	const level = levelOfScope(site.scopePath);
	return {
		messageKey: site.url ? "catalog.share.web-publish.failure.update" : "catalog.share.web-publish.failure.build",
		reasonKey:
			errorCode === "scope_not_found" && level !== "catalog"
				? `catalog.share.web-publish.failure.${level}-not-found`
				: null,
		finishedAt,
		retriesSearchIndexing: false,
	};
};
