import type { ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";
import type { ProviderItemProps } from "@ext/articleProvider/models/types";
import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

/** Answers whether it took the entry; the panel keeps its own way out for everything else. */
export type PublishEntryOpener = (entry: DiffFlattenTreeAnyItem) => boolean;

const openers: PublishEntryOpener[] = [];

/**
 * How a row of the publish panel is opened, from whoever owns what the row is about.
 *
 * The panel knows which row was clicked and nothing else: an article has a route, a fragment has a
 * view, a note has a panel of its own, and each of them is the only place that knows the way in.
 */
export const registerPublishEntryOpener = (opener: PublishEntryOpener) => {
	openers.push(opener);
};

export const openPublishEntry = (entry: DiffFlattenTreeAnyItem): boolean => openers.some((open) => open(entry));

export const resetPublishEntryOpeners = () => {
	openers.length = 0;
};

/** The item of `type` a row of the panel names; `null` for a row of anything else. */
export const providerItemOf = (entry: DiffFlattenTreeAnyItem, type: ArticleProviderType): ProviderItemProps | null => {
	if (entry.type !== "item" || entry.provider?.type !== type) return null;
	return {
		id: entry.provider.id,
		title: entry.name,
		path: entry.filepath.new,
		hasConflict: entry.overview.status === FileStatus.conflict,
	};
};
