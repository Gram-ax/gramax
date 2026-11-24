import articleHealthchecks, { type ArticleHealthcheckGroupKey } from "@ext/healthcheck/logic/articleHealthchecks";

/** An `error` blocks publishing; a `warning` is only shown. The workspace sets each rule's level (`errorCheckLevels.ts`). */
export type CatalogErrorLevel = "error" | "warning";

export interface CatalogErrorGroup {
	type: string;
	title: string;
	message?: string;
}

export const CatalogErrorGroups = {
	markup: { type: "markup", title: "incorrects-content" },
	links: { type: "links", title: "incorrects-paths" },
	unsupported: { type: "unsupported", title: "incorrects-unsupported" },
	images: { type: "images", title: "incorrects-paths" },
	diagrams: { type: "diagrams", title: "incorrects-paths" },
	icons: { type: "icons", title: "incorrects-icons" },
	comments: { type: "comments", title: "incorrects-comments" },
	aliases: { type: "aliases", title: "incorrects-aliases" },
	...(Object.fromEntries(articleHealthchecks.map(({ group }) => [group.type, group])) as Record<
		ArticleHealthcheckGroupKey,
		CatalogErrorGroup
	>),
	title: { type: "title", title: "incorrects-title" },
} as const satisfies Record<string, CatalogErrorGroup>;

export type CatalogErrorGroupKey = keyof typeof CatalogErrorGroups;
