import type { GitMergeResultContent } from "@ext/git/actions/MergeConflictHandler/model/GitMergeResultContent";
import type MergeConflictCaller from "@ext/git/actions/MergeConflictHandler/model/MergeConflictCaller";

interface MergeData {
	ok: boolean;
	/** The conflict is the article's to show, not the merge editor's: there is nothing here to open. */
	deferred?: boolean;
	conflictsPaths?: string[];
	mergeFiles?: GitMergeResultContent[];
	reverseMerge?: boolean;
	caller?: MergeConflictCaller;
	stashRestored?: boolean;
}

export default MergeData;
