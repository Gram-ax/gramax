import type { GitConflictResolution } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
import type { JSONContent } from "@tiptap/core";

export type BulkGitConflictResolution = Extract<GitConflictResolution, "mine" | "incoming">;

const resolveUnresolvedGitConflicts = (node: JSONContent, resolution: BulkGitConflictResolution): number => {
	let count = 0;
	if (node.type === "gitConflict" && !node.attrs?.resolution) {
		node.attrs = { ...node.attrs, resolution };
		count++;
	}
	for (const child of node.content ?? []) count += resolveUnresolvedGitConflicts(child, resolution);
	return count;
};

export default resolveUnresolvedGitConflicts;
