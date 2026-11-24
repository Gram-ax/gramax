import scenarioHealthcheck from "@ext/markdown/elements/scenario/healthcheck/scenarioHealthcheck";
import type { JSONContent } from "@tiptap/core";

export interface ArticleHealthcheckIssue {
	value: string;
	hint?: string;
}

/**
 * What a feature adds to the catalog check: its own group of errors found in an article, and the anchors its elements
 * give the article besides the headings, so links to them are not reported as broken.
 */
export interface ArticleHealthcheck {
	group: { type: string; title: string; message: string };
	check: (editTree: JSONContent) => ArticleHealthcheckIssue[];
	anchors?: (editTree: JSONContent) => string[];
}

const articleHealthchecks = [scenarioHealthcheck] as const satisfies readonly ArticleHealthcheck[];

export type ArticleHealthcheckGroupKey = (typeof articleHealthchecks)[number]["group"]["type"];

export default articleHealthchecks;
