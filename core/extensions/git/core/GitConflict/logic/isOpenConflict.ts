import isIncomingDeletion from "@ext/git/core/GitConflict/logic/incomingDeletion";
import { openDisputes } from "@ext/git/core/GitConflict/logic/mergeProperties";
import isMineDeletion from "@ext/git/core/GitConflict/logic/mineDeletion";
import type { ArticleConflictRecord, ArticlePlacement } from "@ext/git/core/GitConflict/model/ArticleConflict";

export const isFileConflict = (record: Pick<ArticleConflictRecord, "kind"> | null | undefined): boolean =>
	record?.kind === "file";

const isOpenConflict = (record: ArticleConflictRecord): boolean => {
	if (record.deleteOnFinish) return false;
	return record.unresolvedCount > 0 || hasDisputeOutsideText(record);
};

export const hasDisputeOutsideText = (record: ArticleConflictRecord): boolean => disputesOutsideText(record) > 0;

export const isPlacementOpen = (
	record: ArticleConflictRecord,
): record is ArticleConflictRecord & { placement: ArticlePlacement } => !!record.placement && !record.placement.decided;

export const isDeletionOpen = (record: ArticleConflictRecord): boolean =>
	(isIncomingDeletion(record) || isMineDeletion(record)) && record.deleteOnFinish === undefined;

export const disputesOutsideText = (record: ArticleConflictRecord): number =>
	openDisputes(record.properties).length + (isDeletionOpen(record) ? 1 : 0) + (isPlacementOpen(record) ? 1 : 0);

export default isOpenConflict;
