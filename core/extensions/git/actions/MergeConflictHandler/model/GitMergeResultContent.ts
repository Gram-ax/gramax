import type GitMergeResult from "@ext/git/actions/MergeConflictHandler/model/GitMergeResult";

export interface GitMergeResultContent extends GitMergeResult {
	content: string;
	title?: string;
}

export type GitMergeResultArticleConflict = GitMergeResultContent & {
	unresolvedCount: number;
};
