import { incomingCommitSide } from "@ext/git/core/Diff/logic/incomingCommitSide";
import type { ConflictDiffLine } from "@ext/git/core/Diff/logic/model/DiffLine";
import type { PropertyDispute } from "@ext/git/core/GitConflict/logic/mergeProperties";
import type { IncomingCommit } from "@ext/git/core/GitConflict/model/ArticleConflict";
import t from "@ext/localization/locale/translate";
import type { JSONContent } from "@tiptap/core";
import type { Node } from "prosemirror-model";

const paragraph = (text: string): JSONContent[] => [
	{ content: text ? [{ text, type: "text" }] : [], type: "paragraph" },
];

const side = (kind: "mine" | "incoming", value: unknown, commit: IncomingCommit | null) => ({
	...incomingCommitSide(kind === "incoming" ? commit : null),
	absent: typeof value !== "string",
	content: paragraph(typeof value === "string" ? value : t("diff.conflict.title-removed")),
	kind,
	label: "",
	raw: typeof value === "string" ? value : "",
});

const titleConflictLine = (
	doc: Node,
	dispute: PropertyDispute | undefined,
	incomingCommit: IncomingCommit | null,
): ConflictDiffLine | null => {
	const title = doc.firstChild;
	if (!dispute || !title) return null;

	return {
		conflict: {
			base: null,
			incoming: side("incoming", dispute.incoming, incomingCommit),
			mine: side("mine", dispute.mine, null),
			pos: { from: 0, to: title.nodeSize - 1 },
			resolution: dispute.decided ?? null,
		},
		pos: { from: 0, to: title.nodeSize - 1 },
		property: dispute.key,
		type: "conflict",
	};
};

export default titleConflictLine;
