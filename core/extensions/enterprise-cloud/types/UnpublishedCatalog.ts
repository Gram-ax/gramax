export type UnpublishedCatalogReason = "local" | "changes" | "unchecked";

export interface UnpublishedCatalog {
	name: string;
	title: string;
	reason: UnpublishedCatalogReason;
}
