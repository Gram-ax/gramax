import type { ArticleConflictRecord } from "@ext/git/core/GitConflict/model/ArticleConflict";

type Sides = Pick<ArticleConflictRecord, "base" | "incoming" | "mineFallback">;

/**
 * The article the other side deleted while this one kept editing it.
 *
 * There is nothing in the file to see it by: git leaves my version whole, without a marker, and the
 * three frozen sides are the only record that the decision is still open.
 */
const isIncomingDeletion = (sides: Partial<Sides> | undefined | null): boolean =>
	!!sides && !!sides.base && !!sides.mineFallback && !sides.incoming;

export default isIncomingDeletion;
