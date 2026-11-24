import type { PropertyDispute } from "@ext/git/core/GitConflict/logic/mergeProperties";

/** Anything of the article's frontmatter other than its title: its own fields and its catalog properties. */
export const isArticleSetting = (key: string) => key !== "title";

/**
 * With other fields of the article in dispute, the title is answered among them, in one panel over the
 * heading: two stripes there would touch and read as one.
 */
export const hasArticleSettingsDispute = (disputes: PropertyDispute[]) =>
	disputes.some((dispute) => isArticleSetting(dispute.key));
