import { IGNORED_ATTRS, IGNORED_MARKS, PAIR_BY_NODE } from "@ext/git/core/Diff/logic/canonicalChanges";
import type { CompareOptions } from "@ext/git/core/Diff/logic/compareDocuments";
import normalizeForDiff from "@ext/git/core/Diff/logic/normalizeForDiff";
import type { JSONContent } from "@tiptap/core";

/**
 * What the merge compares with, pinned.
 *
 * `contentCompare.minSimilarity` is client-overridable, and inheriting it would make the
 * granularity of a conflict depend on the machine and drift between rounds of the same conflict.
 * The diff view is cosmetic; this merge decides what reaches the file.
 *
 * `normalize` and `ignoreMarks` are not settings and are shared with the view: prosemirror-tables
 * copies the header row's `colwidth` into every body cell after a row insert, so without the first
 * one a locally inserted row makes the whole table a changed region and any incoming edit anywhere
 * in it a conflict nobody can split. Without the second, a comment on one side and an edit on the
 * other become a dispute over text that did not change.
 */
export const CONFLICT_COMPARE_OPTIONS: CompareOptions = Object.freeze({
	ignoreAttrs: IGNORED_ATTRS,
	ignoreMarks: IGNORED_MARKS,
	minMatchLength: 3,
	minSimilarity: 0.3,
	normalize: normalizeForDiff,
	pairBy: PAIR_BY_NODE,
	sensitivity: "word",
});

/** One region both sides changed, in the coordinates of the document the merge returns. */
export interface ThreeWayConflict {
	from: number;
	to: number;
	/** The blocks the merged document keeps until somebody resolves the dispute. */
	base: JSONContent[];
	mine: JSONContent[];
	incoming: JSONContent[];
}

export interface ThreeWayMergeResult {
	/** The base with every one-sided change of both sides applied, disputes left at their base. */
	doc: JSONContent;
	conflicts: ThreeWayConflict[];
}
