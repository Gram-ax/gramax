import type { DiffAstComment } from "@ext/git/core/Diff/logic/commentsDiff/CommentsDiff";
import type { ArticleDeletionKind } from "@ext/git/core/Diff/logic/deletionConflictLine";
import type { GitConflictRegion } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
import type { DiffHunk } from "@ext/VersionControl/DiffHandler/model/DiffHunk";

export type Pos = { from: number; to: number };

export type DiffLineType = "added" | "deleted" | "modified" | "comment" | "breadcrumb" | "conflict";

interface AnyDiffLine {
	type: DiffLineType;
	pos: Pos;
}

export interface AddedDiffLine extends AnyDiffLine {
	type: "added";
}

export interface ModifiedDiffLine extends AnyDiffLine {
	type: "modified";
	oldPos: Pos;
}

export interface DeletedDiffLine extends AnyDiffLine {
	type: "deleted";
	insertAfter: number;
}

export interface BreadcrumbDiffLine extends AnyDiffLine {
	type: "breadcrumb";
	diff: {
		hunks: DiffHunk[];
	};
}

export interface CommentDiffLine extends AnyDiffLine {
	type: "comment";
	comments: DiffAstComment[];
}

export interface ConflictDiffLine extends AnyDiffLine {
	type: "conflict";
	conflict: GitConflictRegion;
	property?: string;
	deletion?: ArticleDeletionKind;
	/** Both sides moved the article: the question is where it stands, not what it says. */
	placement?: { folder: boolean; count: number };
}

export type DiffLine = AddedDiffLine | ModifiedDiffLine | DeletedDiffLine | CommentDiffLine | ConflictDiffLine;
