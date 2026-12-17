import type { ArticleConflictState } from "@app/commands/versionControl/mergeConflict/getArticleConflictState";
import deletionConflictLine, { type ArticleDeletionKind } from "@ext/git/core/Diff/logic/deletionConflictLine";
import type { ConflictDiffLine } from "@ext/git/core/Diff/logic/model/DiffLine";
import titleConflictLine from "@ext/git/core/Diff/logic/titleConflictLine";
import { hasArticleSettingsDispute } from "@ext/git/core/GitConflict/logic/articleSettings";
import type { Node } from "prosemirror-model";

const deletionOf = (data: ArticleConflictState | null): ArticleDeletionKind => {
	if (data?.incomingDeleted) return "incoming";
	return data?.mineDeleted ? "mine" : null;
};

const other = { incoming: "mine", mine: "incoming" } as const;

/** Letting the article go takes the deleting side; keeping it takes the other one. */
const deletionAnswer = (data: ArticleConflictState | null) => {
	const deletion = deletionOf(data);
	if (!deletion) return null;
	if (data?.deleteOnFinish) return deletion;
	return data?.deletionKept ? other[deletion] : null;
};

const articleConflictLines = (doc: Node, data: ArticleConflictState | null): ConflictDiffLine[] =>
	[
		// The stripe stays after the decision, showing which side was taken. Taking it away left the
		// reader with a struck-through article and no control to come back to.
		deletionConflictLine(
			doc,
			deletionOf(data),
			data?.incomingCommit ?? null,
			deletionAnswer(data),
			data?.incomingSource ?? null,
		),
		hasArticleSettingsDispute(data?.disputes ?? [])
			? null
			: titleConflictLine(
					doc,
					data?.disputes.find((dispute) => dispute.key === "title"),
					data?.incomingCommit ?? null,
				),
	].filter((line) => line !== null);

export default articleConflictLines;
