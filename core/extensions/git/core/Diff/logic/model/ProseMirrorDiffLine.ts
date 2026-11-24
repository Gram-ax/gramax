import type {
	AddedDiffLine,
	BreadcrumbDiffLine,
	CommentDiffLine,
	ConflictDiffLine,
	DeletedDiffLine,
	ModifiedDiffLine,
} from "@ext/git/core/Diff/logic/model/DiffLine";
import type { JSONContent } from "@tiptap/core";
import type { Node } from "prosemirror-model";

type ChangedContent = {
	oldContent?: JSONContent;
	newContent?: JSONContent;
	oldNode?: Node;
};

export type ProseMirrorModifiedDiffLine = ModifiedDiffLine & ChangedContent;

export type ProseMirrorDeletedDiffLine = DeletedDiffLine & ChangedContent;

export type ProseMirrorBreadcrumbDiffLine = BreadcrumbDiffLine & ChangedContent;

export type ProseMirrorDiffLine =
	| AddedDiffLine
	| ProseMirrorModifiedDiffLine
	| ProseMirrorDeletedDiffLine
	| CommentDiffLine
	| ConflictDiffLine
	| ProseMirrorBreadcrumbDiffLine;
