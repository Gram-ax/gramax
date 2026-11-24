import type { ProseMirrorDiffLine } from "@ext/git/core/Diff/logic/model/ProseMirrorDiffLine";
import type { Node } from "prosemirror-model";

const spansPastBlock = (doc: Node, diffLine: ProseMirrorDiffLine, pos: number): boolean => {
	const node = doc.nodeAt(pos);
	return !!node && pos + node.nodeSize - 1 < diffLine.pos.to;
};

export default spansPastBlock;
