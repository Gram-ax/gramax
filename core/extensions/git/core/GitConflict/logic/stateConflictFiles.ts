import type GitMergeResult from "@ext/git/actions/MergeConflictHandler/model/GitMergeResult";
import type { RepositoryState, RepositoryUnreadableState } from "@ext/git/core/Repository/state/RepositoryState";

export const getStateConflictFiles = (
	state: RepositoryState | RepositoryUnreadableState | null | undefined,
): GitMergeResult[] =>
	state?.value === "mergeConflict" || state?.value === "stashConflict" ? (state.data?.conflictFiles ?? []) : [];

export const getStateConflictPaths = (
	state: RepositoryState | RepositoryUnreadableState | null | undefined,
): Set<string> => new Set(getStateConflictFiles(state).map((file) => file.path));
