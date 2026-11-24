import type { IncomingCommit } from "@ext/git/core/GitConflict/model/ArticleConflict";
import type { JSONContent } from "@tiptap/core";

const containsGitConflict = (node: JSONContent): boolean =>
	(node.type === "gitConflict" && !node.attrs?.resolution) || node.content?.some(containsGitConflict) === true;

export const countUnresolvedGitConflicts = (node: JSONContent): number =>
	(node.type === "gitConflict" && !node.attrs?.resolution ? 1 : 0) +
	(node.content?.reduce((count, child) => count + countUnresolvedGitConflicts(child), 0) ?? 0);

export const containsGitConflictNode = (node: JSONContent): boolean =>
	node.type === "gitConflict" || node.content?.some(containsGitConflictNode) === true;

export const applyGitConflictMetadata = (node: JSONContent, commit: IncomingCommit): void => {
	if (node.type === "gitConflict") {
		const incoming = node.content?.find((side) => side.attrs?.kind === "incoming");
		if (incoming) {
			incoming.attrs = {
				...incoming.attrs,
				author: commit.authorName,
				date: new Date(commit.timestamp * 1000).toISOString(),
			};
		}
		return;
	}

	node.content?.forEach((child) => applyGitConflictMetadata(child, commit));
};

export default containsGitConflict;
