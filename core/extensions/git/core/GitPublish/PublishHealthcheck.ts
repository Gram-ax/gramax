import type { ArticleConflictSummary } from "@ext/git/core/GitConflict/model/ArticleConflict";

export enum PublishHealthcheckCode {
	Ok = "ok",
	ProtectedBranch = "protected-branch",
	PermissionsUnavailable = "permissions-unavailable",
	NoStorageConnected = "no-storage-connected",
	HasGitConflicts = "has-git-conflicts",
	HasUnresolvedArticleConflicts = "has-unresolved-article-conflicts",
}

export type PublishHealthcheckResult = {
	code: PublishHealthcheckCode;
	conflicts?: PublishArticleConflict[];
	/** A sync's conflicts are open, and the files outside them can still be published. A merge's never. */
	canPublishAround?: boolean;
	/** Set only for failure codes; today just `PermissionsUnavailable` (GES did not answer). */
	cause?: Error;
};

export type PublishArticleConflict = ArticleConflictSummary & {
	kind?: "article" | "file";
};
