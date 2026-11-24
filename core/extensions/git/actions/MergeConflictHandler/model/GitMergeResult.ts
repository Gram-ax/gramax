import type GitMergeStatus from "@ext/git/actions/MergeConflictHandler/model/GitMergeStatus";
import type {
	ArticlePlacement,
	FrozenConflictSide,
	IncomingCommit,
} from "@ext/git/core/GitConflict/model/ArticleConflict";

interface GitMergeResult {
	status: GitMergeStatus;
	path: string;
	base?: FrozenConflictSide | null;
	mineFallback?: FrozenConflictSide | null;
	incoming?: FrozenConflictSide | null;
	incomingCommit?: IncomingCommit;
	incomingChange?: IncomingCommit;
	placement?: ArticlePlacement;
}

export default GitMergeResult;
