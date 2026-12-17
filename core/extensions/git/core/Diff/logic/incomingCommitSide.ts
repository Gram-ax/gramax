import type { IncomingCommit } from "@ext/git/core/GitConflict/model/ArticleConflict";
import type { GitConflictRegion } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";

export const incomingCommitSide = (
	commit: IncomingCommit | null,
	source: { commitOid: string; path: string } | null = null,
) => ({
	author: commit?.authorName ?? null,
	date: commit ? new Date(commit.timestamp * 1000).toISOString() : null,
	...(source ? { source } : {}),
});

const withIncomingCommit = (
	conflicts: GitConflictRegion[],
	commit: IncomingCommit | null,
	source: { commitOid: string; path: string } | null = null,
): GitConflictRegion[] =>
	commit || source
		? conflicts.map((conflict) => ({
				...conflict,
				incoming: { ...conflict.incoming, ...incomingCommitSide(commit, source) },
			}))
		: conflicts;

export default withIncomingCommit;
