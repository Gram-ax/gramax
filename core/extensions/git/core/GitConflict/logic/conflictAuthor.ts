import type { ArticleConflictRecord, IncomingCommit } from "@ext/git/core/GitConflict/model/ArticleConflict";

const conflictAuthor = (
	record: Partial<Pick<ArticleConflictRecord, "incomingChange" | "incomingCommit">> | undefined | null,
): IncomingCommit | null => record?.incomingChange ?? record?.incomingCommit ?? null;

export default conflictAuthor;
