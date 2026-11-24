import type { CatalogError } from "@ext/healthcheck/logic/Healthcheck";

export interface FindingValue {
	value: string;
	hint?: string;
}

export interface ArticleFindings {
	logicPath: string;
	title: string;
	editorLink: string;
	values: FindingValue[];
}

/**
 * A rule's findings, one entry per article in the order the check found them. A text-only finding — «Укажите
 * название статьи» — restates the rule, so it adds no value to its article.
 */
export const groupFindingsByArticle = (findings: CatalogError[]): ArticleFindings[] => {
	const articles = new Map<string, ArticleFindings>();
	for (const { args } of findings) {
		const article = articles.get(args.logicPath) ?? {
			logicPath: args.logicPath,
			title: args.title,
			editorLink: args.editorLink,
			values: [],
		};
		if (!args.isText) article.values.push({ value: args.value, hint: args.hint });
		articles.set(args.logicPath, article);
	}
	return [...articles.values()];
};
