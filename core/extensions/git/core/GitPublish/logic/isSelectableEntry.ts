import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";

// A resource of an article is published with the article: its own checkbox would only echo the article's.
export const isSelectableEntry = (entry: DiffFlattenTreeAnyItem): boolean =>
	entry.type === "item" || (entry.type === "resource" && !entry.parentPath?.path);
