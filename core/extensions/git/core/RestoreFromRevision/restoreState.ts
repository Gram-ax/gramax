import { CATEGORY_ROOT_FILENAME } from "@app/config/const";
import type {
	DiffFlattenTreeAnyItem,
	DiffFlattenTreeItemType,
} from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { getDiscardPaths } from "@ext/git/core/GitPublish/logic/getDiscardPaths";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

/** An article row of a commit card: where the article file was before the commit and where the commit left it. */
export type RestoreItem = { old: string; new: string };

export type RestoreBlock = "unpublished" | "occupied" | "moved" | "merge";

export type RestoreState =
	| { kind: "hidden" }
	| { kind: "enabled"; items: RestoreItem[] }
	| { kind: "disabled"; reason: RestoreBlock };

export type RestoreContext = {
	/** The commit has exactly one parent and the catalog can be published from here. */
	canRestore: boolean;
	hasConflicts: boolean;
	isUnpublished: (repoPath: string) => boolean;
};

const RESTORABLE = new Set([FileStatus.delete, FileStatus.modified, FileStatus.rename]);
const HIDDEN: RestoreState = { kind: "hidden" };

const isRestorable = (entry: DiffFlattenTreeAnyItem): entry is DiffFlattenTreeItemType =>
	entry.type === "item" && RESTORABLE.has(entry.overview.status);

export const isSectionRow = (entry: DiffFlattenTreeAnyItem) =>
	entry.type === "item" && entry.filepath.old.endsWith(CATEGORY_ROOT_FILENAME);

/** The rows a section row stands for in a flattened commit tree: the ones after it that sit deeper. */
export const rowsUnder = (entries: DiffFlattenTreeAnyItem[], index: number): DiffFlattenTreeAnyItem[] => {
	const rows: DiffFlattenTreeAnyItem[] = [];
	for (let i = index + 1; i < entries.length && entries[i].indent > entries[index].indent; i++) rows.push(entries[i]);
	return rows;
};

const blockOf = (entry: DiffFlattenTreeItemType, context: RestoreContext): RestoreBlock | null => {
	const { status } = entry.overview;
	// The live catalog has an article where the deleted one stood, or no longer has the changed one where it was.
	if (status === FileStatus.delete && entry.livePathname) return "occupied";
	if (status !== FileStatus.delete && !entry.livePathname) return "moved";
	if (getDiscardPaths(entry).some(context.isUnpublished)) return "unpublished";
	return null;
};

/**
 * Whether a row of a commit card offers "return as it was before this change". A section row returns the section
 * with every article of it the commit touched; the articles the commit created stay out.
 */
export const getRestoreState = (
	entry: DiffFlattenTreeAnyItem,
	context: RestoreContext,
	rowsBelow: DiffFlattenTreeAnyItem[] = [],
): RestoreState => {
	if (!context.canRestore || !isRestorable(entry)) return HIDDEN;
	if (context.hasConflicts) return { kind: "disabled", reason: "merge" };

	const rows = [entry, ...(isSectionRow(entry) ? rowsBelow.filter(isRestorable) : [])];
	for (const row of rows) {
		const reason = blockOf(row, context);
		if (reason) return { kind: "disabled", reason };
	}
	return { kind: "enabled", items: rows.map((row) => ({ old: row.filepath.old, new: row.filepath.new })) };
};

/** `a/b/c.md` needs `a/b/_index.md` and `a/_index.md`: a folder without its page turns into a section without a title. */
export const sectionPagesOf = (repoPath: string): string[] => {
	const parts = repoPath.split("/").slice(0, -1);
	const pages: string[] = [];
	for (let i = parts.length; i > 0; i--) {
		const page = [...parts.slice(0, i), CATEGORY_ROOT_FILENAME].join("/");
		if (page !== repoPath) pages.push(page);
	}
	return pages;
};
