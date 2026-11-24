import type { DiffFlattenTreeAnyItem, TotalOverview } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

const isCommentsResource = (entry: DiffFlattenTreeAnyItem): boolean =>
	entry.type === "resource" &&
	(entry.filepath.new.endsWith(".comments.yaml") || entry.filepath.old.endsWith(".comments.yaml"));

export const isDiffEntryVisible = (entry: DiffFlattenTreeAnyItem, extendedMode: boolean): boolean => {
	if (extendedMode || entry.type !== "resource") return true;
	return !entry.parentPath?.path && !isCommentsResource(entry);
};

/** How many selected entries the user sees in the current display mode. */
export const countSelectedVisibleEntries = (
	changes: DiffFlattenTreeAnyItem[],
	extendedMode: boolean,
	isSelected: (entry: DiffFlattenTreeAnyItem) => boolean,
): number => changes?.filter((entry) => isDiffEntryVisible(entry, extendedMode) && isSelected(entry)).length ?? 0;

/** Added / modified / deleted totals over the entries the user sees in the current display mode. */
export const countVisibleOverview = (changes: DiffFlattenTreeAnyItem[], extendedMode: boolean): TotalOverview => {
	const overview: TotalOverview = { added: 0, modified: 0, deleted: 0 };
	// A resource referenced by several articles is listed under each of them, but it is still one file
	const countedResources = new Set<string>();

	for (const entry of changes ?? []) {
		if (entry.type === "node" || !isDiffEntryVisible(entry, extendedMode)) continue;
		if (entry.type === "resource") {
			const key = `${entry.filepath.old}→${entry.filepath.new}`;
			if (countedResources.has(key)) continue;
			countedResources.add(key);
		}
		// An article whose only changes are in its resources: in extended mode those changes show in the resource rows
		if (extendedMode && !entry.isChanged) continue;
		if (entry.overview.status === FileStatus.new) overview.added++;
		else if (entry.overview.status === FileStatus.delete) overview.deleted++;
		else overview.modified++;
	}

	return overview;
};

/** Bytes of the selected files, the folded-away ones included: an article's LFS video goes out though its row is hidden. */
export const countSelectedBytes = (
	changes: DiffFlattenTreeAnyItem[],
	isSelected: (entry: DiffFlattenTreeAnyItem) => boolean,
): number => {
	const sizes = new Map<string, number>();
	for (const entry of changes ?? []) {
		if (entry.type !== "node" && isSelected(entry)) sizes.set(entry.filepath.new, entry.overview.size);
	}
	return Array.from(sizes.values()).reduce((total, size) => total + size, 0);
};
