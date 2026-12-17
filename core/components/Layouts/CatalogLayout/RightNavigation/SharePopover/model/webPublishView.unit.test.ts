import type { StaticSiteState } from "@ext/enterprise-cloud/GesCloudApi";
import { webPublishFailureOf, webPublishViewOf } from "./webPublishView";

const PUBLISHED: StaticSiteState = {
	scopePath: "",
	url: "https://site-1.sites.example.com/docs",
	branch: "main",
	searchIndexing: false,
	activeBuild: null,
	lastFailure: null,
};

describe("webPublishViewOf", () => {
	it("knows a catalog that has never been published", () => {
		expect(webPublishViewOf(null)).toEqual({ status: "unpublished" });
	});

	it("gives the address of a published site", () => {
		expect(webPublishViewOf(PUBLISHED)).toEqual({ status: "published", url: PUBLISHED.url });
	});

	it("shows a running or queued build as publishing, published before or not", () => {
		const building = { kind: "build", cancelRequested: false } as const;

		expect(webPublishViewOf({ ...PUBLISHED, activeBuild: building })).toEqual({ status: "publishing" });
		expect(webPublishViewOf({ ...PUBLISHED, url: null, activeBuild: building })).toEqual({
			status: "publishing",
		});
	});

	it("shows a build whose cancellation was asked for as cancelling", () => {
		const cancelling = { kind: "build", cancelRequested: true } as const;

		expect(webPublishViewOf({ ...PUBLISHED, activeBuild: cancelling })).toEqual({ status: "cancelling" });
	});

	it("shows a site being taken down as unpublishing", () => {
		const unpublishing = { kind: "unpublish", cancelRequested: false } as const;

		expect(webPublishViewOf({ ...PUBLISHED, activeBuild: unpublishing })).toEqual({ status: "unpublishing" });
	});

	it("keeps a site whose builds have all failed as not published", () => {
		const failed: StaticSiteState = {
			...PUBLISHED,
			url: null,
			lastFailure: { kind: "build", errorCode: "build_failed", finishedAt: "2026-11-18T10:00:00Z" },
		};

		expect(webPublishViewOf(failed)).toEqual({ status: "unpublished" });
	});
});

describe("webPublishFailureOf", () => {
	const FAILED_AT = "2026-11-19T10:00:00Z";
	const failedBuild = (errorCode: string) =>
		({ kind: "build", errorCode, finishedAt: FAILED_AT }) as StaticSiteState["lastFailure"];

	it("knows no failure of a site whose last job succeeded", () => {
		expect(webPublishFailureOf(PUBLISHED)).toBeNull();
		expect(webPublishFailureOf(null)).toBeNull();
	});

	it("tells a failed update of a published site from a site that never got published", () => {
		expect(webPublishFailureOf({ ...PUBLISHED, lastFailure: failedBuild("build_failed") })).toEqual({
			messageKey: "catalog.share.web-publish.failure.update",
			reasonKey: null,
			finishedAt: FAILED_AT,
			retriesSearchIndexing: false,
		});
		expect(
			webPublishFailureOf({ ...PUBLISHED, url: null, lastFailure: failedBuild("build_failed") }),
		).toMatchObject({ messageKey: "catalog.share.web-publish.failure.build" });
	});

	it("says that the article is gone from the branch", () => {
		const site = { ...PUBLISHED, scopePath: "prd/plans.md", lastFailure: failedBuild("scope_not_found") };

		expect(webPublishFailureOf(site)?.reasonKey).toBe("catalog.share.web-publish.failure.article-not-found");
	});

	it("reports a failed unpublish", () => {
		const site = {
			...PUBLISHED,
			lastFailure: { kind: "unpublish", errorCode: "abandoned", finishedAt: FAILED_AT },
		} as const;

		expect(webPublishFailureOf(site)?.messageKey).toBe("catalog.share.web-publish.failure.unpublish");
	});

	it("reports a failed change of search engine indexing", () => {
		const site = {
			...PUBLISHED,
			lastFailure: { kind: "indexing", errorCode: "indexing_failed", finishedAt: FAILED_AT },
		} as const;

		expect(webPublishFailureOf(site)).toMatchObject({
			messageKey: "catalog.share.web-publish.failure.search-indexing",
			retriesSearchIndexing: true,
		});
	});

	it("keeps a site published while search engine indexing is being changed", () => {
		const indexing = { kind: "indexing", cancelRequested: false } as const;

		expect(webPublishViewOf({ ...PUBLISHED, activeBuild: indexing })).toEqual({
			status: "published",
			url: PUBLISHED.url,
		});
	});

	it("leaves the failure out while a new job runs", () => {
		const site: StaticSiteState = {
			...PUBLISHED,
			activeBuild: { kind: "build", cancelRequested: false },
			lastFailure: failedBuild("build_failed"),
		};

		expect(webPublishFailureOf(site)).toBeNull();
	});
});
