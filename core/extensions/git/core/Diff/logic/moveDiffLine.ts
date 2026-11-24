import type { ProseMirrorBreadcrumbDiffLine } from "@ext/git/core/Diff/logic/model/ProseMirrorDiffLine";
import type { ArticleMoveRecord } from "@ext/git/core/GitConflict/model/ArticleConflict";
import { getDiff } from "@ext/VersionControl/DiffHandler/DiffHandler";

const moveDiffLine = (move: ArticleMoveRecord | null): ProseMirrorBreadcrumbDiffLine | null => {
	if (!move) return null;
	return {
		diff: { hunks: getDiff(move.oldPath, move.path, { words: false }).changes },
		newContent: [] as never,
		oldContent: [] as never,
		pos: null,
		type: "breadcrumb",
	};
};

export default moveDiffLine;
