import type { ArticleConflictRecord } from "@ext/git/core/GitConflict/model/ArticleConflict";

type Sides = Pick<ArticleConflictRecord, "base" | "incoming" | "mineFallback">;

const isMineDeletion = (sides: Partial<Sides> | undefined | null): boolean =>
	!!sides && !!sides.base && !sides.mineFallback && !!sides.incoming;

export default isMineDeletion;
