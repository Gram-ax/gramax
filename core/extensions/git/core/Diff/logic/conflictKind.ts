import type { ArticleDeletionKind } from "@ext/git/core/Diff/logic/deletionConflictLine";
import type {
	GitConflictRegion,
	GitConflictSideData,
} from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
import type { JSONContent } from "@tiptap/core";

export type ConflictKind =
	| "changed"
	| "added"
	| "deleted-there"
	| "deleted-here"
	| "title"
	| "article-deleted-there"
	| "article-deleted-here"
	| "moved"
	| "folder-moved";

interface ConflictKindInput {
	conflict: Pick<GitConflictRegion, "mine" | "incoming" | "base">;
	property?: string;
	deletion?: ArticleDeletionKind;
	placement?: { folder: boolean };
}

const isBlank = (node: JSONContent): boolean => (node.type === "paragraph" ? !node.content?.length : false);

const isEmpty = (side: Pick<GitConflictSideData, "content" | "absent"> | null) =>
	!!side && (!!side.absent || side.content.every(isBlank));

export const conflictKind = ({ conflict, property, deletion, placement }: ConflictKindInput): ConflictKind => {
	if (placement) return placement.folder ? "folder-moved" : "moved";
	if (deletion === "incoming") return "article-deleted-there";
	if (deletion === "mine") return "article-deleted-here";
	if (property) return "title";
	if (isEmpty(conflict.incoming)) return "deleted-there";
	if (isEmpty(conflict.mine)) return "deleted-here";
	if (isEmpty(conflict.base)) return "added";
	return "changed";
};

/** Keeping both sides only makes sense when each of them brought a block of its own. */
export const canKeepBoth = (kind: ConflictKind) => kind === "added";
