import { IGNORED_ATTRS } from "@ext/git/core/Diff/logic/canonicalChanges";
import type { CompareOptions } from "@ext/git/core/Diff/logic/compareDocuments";

export const conflictPreviewCompareOptions = (): CompareOptions => ({
	ignoreAttrs: IGNORED_ATTRS,
	minMatchLength: 15,
	minSimilarity: 0,
	sensitivity: "word",
});
