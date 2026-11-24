import type { ThreeWayConflict, ThreeWayMergeResult } from "@ext/git/core/Diff/logic/conflicts/model";
import type { JSONContent } from "@tiptap/core";
import type { Schema } from "prosemirror-model";

export interface ConflictSideLabels {
	mine: string;
	incoming: string;
}

const sideTypes = {
	base: "gitConflictBaseSide",
	incoming: "gitConflictIncomingSide",
	mine: "gitConflictMineSide",
} as const;

const side = (kind: keyof typeof sideTypes, label: string, blocks: JSONContent[]): JSONContent => ({
	attrs: { author: null, date: null, kind, label, raw: "" },
	content: blocks,
	type: sideTypes[kind],
});

const conflictNode = (conflict: ThreeWayConflict, labels: ConflictSideLabels): JSONContent => ({
	attrs: { raw: "", resolution: null },
	content: [
		side("mine", labels.mine, conflict.mine),
		side("base", "", conflict.base),
		side("incoming", labels.incoming, conflict.incoming),
	],
	type: "gitConflict",
});

const buildConflictDocument = (
	merged: ThreeWayMergeResult,
	labels: ConflictSideLabels,
	schema: Schema,
): JSONContent => {
	if (!merged.conflicts.length) return merged.doc;

	const content = merged.doc.content ?? [];
	const positions = [0];
	schema
		.nodeFromJSON(merged.doc)
		.forEach((child) => positions.push(positions[positions.length - 1] + child.nodeSize));

	const disputes = merged.conflicts
		.map((conflict) => ({ conflict, from: positions.indexOf(conflict.from), to: positions.indexOf(conflict.to) }))
		.sort((left, right) => left.from - right.from);

	const built: JSONContent[] = [];
	let index = 0;
	for (const dispute of disputes) {
		for (; index < dispute.from; index++) built.push(content[index]);
		built.push(conflictNode(dispute.conflict, labels));
		index = dispute.to;
	}
	for (; index < content.length; index++) built.push(content[index]);

	return { content: built, type: "doc" };
};

export default buildConflictDocument;
