import type { ThreeWayConflict, ThreeWayMergeResult } from "@ext/git/core/Diff/logic/conflicts/model";
import { resolutionOrder } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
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

const sideBlocks = (node: JSONContent, kind: "mine" | "incoming"): JSONContent[] =>
	node.content?.find((child) => child.attrs?.kind === kind)?.content ?? [];

const flattenNestedConflict = (node: JSONContent, prefer: "mine" | "incoming"): JSONContent[] => {
	if (node.type === "gitConflict") {
		const order = node.attrs?.resolution ? resolutionOrder(node.attrs.resolution) : [prefer];
		return order.flatMap((kind) => sideBlocks(node, kind)).flatMap((child) => flattenNestedConflict(child, prefer));
	}
	if (!node.content) return [node];
	return [{ ...node, content: node.content.flatMap((child) => flattenNestedConflict(child, prefer)) }];
};

const side = (kind: keyof typeof sideTypes, label: string, blocks: JSONContent[]): JSONContent => ({
	attrs: { author: null, date: null, kind, label, raw: "" },
	content: blocks.flatMap((block) => flattenNestedConflict(block, kind === "incoming" ? "incoming" : "mine")),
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
	const content = merged.doc.content ?? [];
	if (!merged.conflicts.length) {
		return { content: content.flatMap((block) => flattenNestedConflict(block, "mine")), type: "doc" };
	}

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
		for (; index < dispute.from; index++) built.push(...flattenNestedConflict(content[index], "mine"));
		built.push(conflictNode(dispute.conflict, labels));
		index = dispute.to;
	}
	for (; index < content.length; index++) built.push(...flattenNestedConflict(content[index], "mine"));

	return { content: built, type: "doc" };
};

export default buildConflictDocument;
