import type { ArticlePlacementState } from "@app/commands/versionControl/mergeConflict/getArticleConflictState";
import { incomingCommitSide } from "@ext/git/core/Diff/logic/incomingCommitSide";
import type { ConflictDiffLine } from "@ext/git/core/Diff/logic/model/DiffLine";
import type { IncomingCommit } from "@ext/git/core/GitConflict/model/ArticleConflict";
import type { JSONContent } from "@tiptap/core";

const PATH_SEPARATOR = " › ";

const where = (folders: string[], title: string): JSONContent[] => [
	{ content: [{ text: [...folders, title].join(PATH_SEPARATOR), type: "text" }], type: "paragraph" },
];

const placementConflictLine = (
	placement: ArticlePlacementState | null,
	incomingCommit: IncomingCommit | null,
): ConflictDiffLine | null => {
	if (!placement) return null;
	// Outside the document: the panels open by position, and the title's conflict already holds 0.
	const pos = { from: -1, to: -1 };
	return {
		conflict: {
			base: null,
			incoming: {
				...incomingCommitSide(incomingCommit),
				content: where(placement.incoming, placement.title),
				kind: "incoming",
				label: "",
				raw: "",
			},
			mine: {
				author: null,
				content: where(placement.mine, placement.title),
				date: null,
				kind: "mine",
				label: "",
				raw: "",
			},
			pos,
			resolution: placement.decided,
		},
		placement: { count: placement.count, folder: placement.folder },
		pos,
		type: "conflict",
	};
};

export default placementConflictLine;
