import { incomingCommitSide } from "@ext/git/core/Diff/logic/incomingCommitSide";
import type { ConflictDiffLine } from "@ext/git/core/Diff/logic/model/DiffLine";
import type { IncomingCommit } from "@ext/git/core/GitConflict/model/ArticleConflict";
import t from "@ext/localization/locale/translate";
import type { GitConflictResolution } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
import type { JSONContent } from "@tiptap/core";
import type { Node } from "prosemirror-model";

export type ArticleDeletionKind = "incoming" | "mine" | null;

const paragraph = (text: string): JSONContent[] => [{ content: [{ text, type: "text" }], type: "paragraph" }];

const deletionConflictLine = (
	doc: Node,
	deletion: ArticleDeletionKind,
	incomingCommit: IncomingCommit | null,
	resolution: GitConflictResolution | null = null,
	incomingSource: { commitOid: string; path: string } | null = null,
): ConflictDiffLine | null => {
	if (!deletion) return null;

	const pos = { from: 0, to: doc.content.size };
	const article = doc.toJSON().content ?? [];
	const incomingDeleted = deletion === "incoming";
	return {
		conflict: {
			base: null,
			incoming: {
				...incomingCommitSide(incomingCommit, incomingDeleted ? null : incomingSource),
				absent: incomingDeleted,
				content: incomingDeleted ? paragraph(t("diff.conflict.article-deleted")) : article,
				kind: "incoming",
				label: "",
				raw: "",
			},
			mine: {
				absent: !incomingDeleted,
				author: null,
				content: incomingDeleted ? article : paragraph(t("diff.conflict.article-deleted-by-me")),
				date: null,
				kind: "mine",
				label: "",
				raw: "",
			},
			pos,
			resolution,
		},
		deletion,
		pos,
		type: "conflict",
	};
};

export default deletionConflictLine;
