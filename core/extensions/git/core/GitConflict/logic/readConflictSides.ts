import type ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";
import type { ArticleConflictRecord, FrozenConflictSide } from "@ext/git/core/GitConflict/model/ArticleConflict";

export interface ConflictSides {
	base: string;
	incoming: string;
}

export const readFrozenSide = async (
	side: FrozenConflictSide | null,
	manifest: ConflictManifestProvider,
): Promise<string | null> => {
	if (!side) return null;
	const snapshot = await manifest.readSnapshot(side);
	return snapshot.kind === "available" ? snapshot.content : null;
};

const readConflictSides = async (
	record: ArticleConflictRecord,
	manifest: ConflictManifestProvider,
): Promise<ConflictSides | null> => {
	const [base, incoming] = await Promise.all([
		readFrozenSide(record.base, manifest),
		readFrozenSide(record.incoming, manifest),
	]);
	// Both sides added the article: there is no ancestor, which is an empty one, not a missing one.
	const ancestor = record.base ? base : "";
	return ancestor === null || incoming === null ? null : { base: ancestor, incoming };
};

export default readConflictSides;
