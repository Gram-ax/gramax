import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";

/** A file published with the row above it: an article's resource, or a settings file under its settings row. */
export const isOwnedResource = (entry: DiffFlattenTreeAnyItem): boolean =>
	entry.type === "resource" && (!!entry.parentPath?.path || !!entry.ownerPath);

// An owned file goes out with its row: its own checkbox would only echo the row's.
export const isSelectableEntry = (entry: DiffFlattenTreeAnyItem): boolean =>
	entry.type === "item" || (entry.type === "resource" && !isOwnedResource(entry));
