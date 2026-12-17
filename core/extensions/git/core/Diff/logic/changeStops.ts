import type { ArticleConflictState } from "@app/commands/versionControl/mergeConflict/getArticleConflictState";
import { ARTICLE_PANELS } from "@ext/git/core/Diff/components/store/OpenConflictStore";
import type { ProseMirrorDiffLine } from "@ext/git/core/Diff/logic/model/ProseMirrorDiffLine";
import { hasArticleSettingsDispute, hasCatalogPropertyDispute } from "@ext/git/core/GitConflict/logic/articleSettings";
import type { GitConflictRegion } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
import type { DiffChange } from "@gaurussel/tiptap-diff-utility";

export interface ChangeStop {
	pos: number;
	isDeleted: boolean;
	order: number;
	/** The panel the stop opens, when it is not the one at `pos`. */
	panel?: number;
}

/** Must follow the rendering rules (one stop per drawn bar or seam), or the counter disagrees with the screen. */
const changeStops = (changes: DiffChange[], conflicts: GitConflictRegion[] = []): ChangeStop[] => {
	const seams = new Set<number>();
	const stops: ChangeStop[] = conflicts.map((conflict) => ({
		pos: conflict.pos.from,
		isDeleted: false,
		order: conflict.pos.from,
	}));
	const insideConflict = (pos: number | undefined) =>
		pos !== undefined && conflicts.some((conflict) => pos >= conflict.pos.from && pos <= conflict.pos.to);

	changes.forEach((change) => {
		if (insideConflict(change.posB ?? change.from)) return;
		if (change.type === "deleted") {
			if (change.from === undefined || seams.has(change.from)) return;
			seams.add(change.from);
			stops.push({ pos: change.from, isDeleted: true, order: change.from });
			return;
		}

		if (change.posB === undefined) return;
		stops.push({ pos: change.posB, isDeleted: false, order: change.posB });
	});

	return stops.sort((left, right) => left.order - right.order);
};

export const conflictStops = (lines: ProseMirrorDiffLine[]): ChangeStop[] =>
	lines
		.filter((line) => line.type === "conflict")
		.map((line) => ({ isDeleted: false, order: line.pos.from, pos: line.pos.from }))
		.sort((left, right) => left.order - right.order);

export const nextStopIndex = (total: number, current: number | null, direction: 1 | -1): number | null => {
	if (total <= 0) return null;
	if (current === null) return direction === 1 ? 0 : total - 1;
	return (current + direction + total) % total;
};

/**
 * Disputes of the article as a whole — its place and its frontmatter — counted with the rest and
 * reached from the top of the article, where their stripes stand.
 */
export const articlePanelStops = (data: ArticleConflictState | null): ChangeStop[] => {
	if (!data) return [];
	const disputes = data.disputes;
	return [
		data.placement ? ARTICLE_PANELS.placement : null,
		hasArticleSettingsDispute(disputes) ? ARTICLE_PANELS.settings : null,
		hasCatalogPropertyDispute(disputes) ? ARTICLE_PANELS.properties : null,
	]
		.filter((panel) => panel !== null)
		.map((panel) => ({ isDeleted: false, order: -1, panel, pos: 0 }));
};

export default changeStops;
