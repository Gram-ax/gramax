import {
	type GitConflictResolution,
	resolutionOrder,
} from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
import type { Node } from "prosemirror-model";

const SIDES: Record<string, "mine" | "incoming"> = {
	gitConflictIncomingSide: "incoming",
	gitConflictMineSide: "mine",
};

const flattenGitConflict = (node: Node, parent: Node): "unwrap" | "skip" | "mask" | undefined => {
	if (node.type.name === "gitConflict") return node.attrs.resolution ? "unwrap" : "mask";
	if (node.type.name === "gitConflictBaseSide") return "skip";
	const side = SIDES[node.type.name];
	if (!side) return undefined;

	const resolution = parent.attrs.resolution as GitConflictResolution | null;
	const shown = resolution ? resolutionOrder(resolution) : ["mine"];
	return shown.includes(side) ? "unwrap" : "skip";
};

export default flattenGitConflict;
