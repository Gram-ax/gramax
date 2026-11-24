import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import type { PublishArticleConflict } from "@ext/git/core/GitPublish/PublishHealthcheck";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

export type CatalogConflictTarget = {
	ordinal: number;
	path: string;
	pathname?: string;
	entry?: DiffFlattenTreeAnyItem;
};

const conflictTargets = (
	conflicts: PublishArticleConflict[],
	entries: DiffFlattenTreeAnyItem[] = [],
): CatalogConflictTarget[] => {
	const byPath = new Map(conflicts.map((conflict) => [conflict.path, conflict]));

	return entries.flatMap<CatalogConflictTarget>((entry) => {
		if (entry.type === "node" || entry.overview.status !== FileStatus.conflict) return [];
		if (entry.type === "item") {
			const conflict = byPath.get(entry.filepath.new) ?? byPath.get(entry.filepath.old);
			return Array.from({ length: conflict?.count ?? 1 }, (_, ordinal) => ({
				ordinal,
				path: entry.filepath.new,
				pathname: entry.pathname,
			}));
		}
		return [{ entry, ordinal: 0, path: entry.filepath.new }];
	});
};

export default conflictTargets;
