import { findMergeConflict } from "@ext/git/actions/MergeConflictHandler/logic/MergeConflictFinder";
import takeMarkerSide from "@ext/git/core/GitConflict/logic/takeMarkerSide";
import matter from "gray-matter";

export interface MaterializedProperties {
	props: Record<string, unknown>;
	source: "working-copy" | "snapshot";
}

const readProperties = (markdown: string): Record<string, unknown> | null => {
	try {
		const { data } = matter(markdown, {});
		return data && typeof data === "object" ? (data as Record<string, unknown>) : null;
	} catch {
		return null;
	}
};

/**
 * The reader's own property block, unless git's markers are inside it and it cannot be read at all.
 *
 * The body has the same rule and its own function: a working copy can have a readable block and
 * unreadable markers in its text, or the other way round.
 */
const materializeMineProperties = (workingCopy: string, snapshot: string | null): MaterializedProperties | null => {
	// Markers first, always: git can split the block or wrap the whole of it, and a file that starts
	// with a marker parses as "no properties at all" instead of failing. Taking that answer would
	// erase every property the reader has, quietly and without a dispute.
	if (findMergeConflict(workingCopy).length) {
		const fromMarkers = readProperties(takeMarkerSide(workingCopy, "mine"));
		if (fromMarkers) return { props: fromMarkers, source: "working-copy" };
	}

	const fromWorkingCopy = readProperties(workingCopy);
	if (fromWorkingCopy) return { props: fromWorkingCopy, source: "working-copy" };

	if (snapshot === null) return null;
	const fromSnapshot = readProperties(snapshot);
	return fromSnapshot ? { props: fromSnapshot, source: "snapshot" } : null;
};

export default materializeMineProperties;
