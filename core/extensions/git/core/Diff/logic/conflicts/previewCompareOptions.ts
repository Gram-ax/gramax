import { IGNORED_ATTRS, PAIR_BY_NODE } from "@ext/git/core/Diff/logic/canonicalChanges";
import type { CompareOptions } from "@ext/git/core/Diff/logic/compareDocuments";
import normalizeForDiff from "@ext/git/core/Diff/logic/normalizeForDiff";

export const conflictPreviewCompareOptions = (): CompareOptions => ({
	ignoreAttrs: IGNORED_ATTRS,
	minMatchLength: 15,
	minSimilarity: 0,
	normalize: normalizeForDiff,
	pairBy: PAIR_BY_NODE,
	sensitivity: "word",
});
