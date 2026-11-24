import type { CatalogErrorGroupKey, CatalogErrorLevel } from "@core/FileStructue/Catalog/CatalogErrorGroups";
import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { type ErrorCheckLevels, shownLevel } from "@ext/healthcheck/logic/errorCheckLevels";
import type { CatalogErrors } from "@ext/healthcheck/logic/Healthcheck";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

export interface ArticleProblem {
	group: CatalogErrorGroupKey;
	level: CatalogErrorLevel;
	value: string;
	hint?: string;
}

/** Problems of each checked article, keyed by the file path the panel sent. */
export type ArticleProblems = ReadonlyMap<string, ArticleProblem[]>;

/** The articles of the change list to check: every changed article except a deleted one. */
export const getCheckedFilePaths = (entries: DiffFlattenTreeAnyItem[] = []): string[] =>
	entries
		.filter((entry) => entry.type === "item" && entry.overview.status !== FileStatus.delete)
		.map((entry) => (entry.type === "item" ? entry.filepath.new : null));

export const groupProblemsByFile = (errors: Partial<CatalogErrors>, levels: ErrorCheckLevels): ArticleProblems => {
	const problems = new Map<string, ArticleProblem[]>();
	for (const [group, list] of Object.entries(errors) as [
		CatalogErrorGroupKey,
		CatalogErrors[CatalogErrorGroupKey],
	][]) {
		const level = group in levels ? shownLevel(levels, group) : null;
		if (!level) continue;
		for (const { args } of list ?? []) {
			if (!args?.filePath) continue;
			const fileProblems = problems.get(args.filePath) ?? [];
			fileProblems.push({ group, level, value: args.value, hint: args.hint });
			problems.set(args.filePath, fileProblems);
		}
	}
	return problems;
};

export const hasError = (problems: ArticleProblem[] = []) => problems.some(({ level }) => level === "error");

export interface ArticleCheckSummary {
	errors: number;
	errorArticles: number;
	warnings: number;
	/** Selected articles with an error: these block publishing. */
	blockingArticles: number;
}

export const summarizeArticleCheck = (
	problems: ArticleProblems,
	isSelected: (filePath: string) => boolean,
): ArticleCheckSummary => {
	const summary: ArticleCheckSummary = { errors: 0, errorArticles: 0, warnings: 0, blockingArticles: 0 };
	for (const [filePath, fileProblems] of problems) {
		const errors = fileProblems.filter(({ level }) => level === "error").length;
		summary.errors += errors;
		summary.warnings += fileProblems.length - errors;
		if (!errors) continue;
		summary.errorArticles++;
		if (isSelected(filePath)) summary.blockingArticles++;
	}
	return summary;
};
