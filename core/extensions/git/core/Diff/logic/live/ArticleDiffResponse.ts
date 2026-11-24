import type { ArticleDiffData } from "@core/SitePresenter/types/ArticlePage";
import type { DiffItemContentData } from "@ext/git/core/GitDiffItemCreator/DiffItemContent/DiffItemContent";

/**
 * `baseline: null` — no old side (added file or first commit); `revision: null` — no file in that revision.
 */
export interface ArticleDiffResponse {
	sideBarData: ArticleDiffData["sideBarData"] | null;
	scope?: ArticleDiffData["scope"];
	oldScope?: ArticleDiffData["oldScope"];
	baseline: DiffItemContentData | null;
	revision?: DiffItemContentData | null;
}
