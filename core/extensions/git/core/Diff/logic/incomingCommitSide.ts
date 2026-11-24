import type { IncomingCommit } from "@ext/git/core/GitConflict/model/ArticleConflict";
import type { GitConflictRegion } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";

export const incomingCommitSide = (commit: IncomingCommit | null) => ({
	author: commit?.authorName ?? null,
	date: commit ? new Date(commit.timestamp * 1000).toISOString() : null,
});

const withIncomingCommit = (conflicts: GitConflictRegion[], commit: IncomingCommit | null): GitConflictRegion[] =>
	commit
		? conflicts.map((conflict) => ({
				...conflict,
				incoming: { ...conflict.incoming, ...incomingCommitSide(commit) },
			}))
		: conflicts;

export default withIncomingCommit;
