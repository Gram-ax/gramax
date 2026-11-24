import type { SyncCount, SyncCounts } from "@app/commands/storage/getAllSyncCount";
import type { CatalogSyncValue, CatalogSyncValues } from "./GlobalSyncCount";

// A held catalog was not counted: the client keeps its own value and takes the older count only in its place.
const fromAnswer = (current: CatalogSyncValue | undefined, answer: SyncCount | undefined) => {
	if (!answer?.held) return answer as CatalogSyncValue | undefined;
	const { held, ...count } = answer;
	return current ?? (count.hasChanges === undefined ? undefined : (count as CatalogSyncValue));
};

/** A catalog missing from the answer is gone from the workspace, unless the client updated it after asking. */
export const mergeSyncCounts = (
	current: CatalogSyncValues,
	answer: SyncCounts,
	updatedSinceAsked: (catalogName: string) => boolean,
): CatalogSyncValues => {
	const merged: CatalogSyncValues = {};
	for (const name of new Set([...Object.keys(current), ...Object.keys(answer)])) {
		const value = updatedSinceAsked(name) ? current[name] : fromAnswer(current[name], answer[name]);
		if (value) merged[name] = value;
	}
	return merged;
};
