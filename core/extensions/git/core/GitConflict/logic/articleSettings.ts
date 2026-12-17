import { catalogPropertyId, type PropertyDispute } from "@ext/git/core/GitConflict/logic/mergeProperties";

export const isCatalogProperty = (key: string) => catalogPropertyId(key) !== null;

export const hasCatalogPropertyDispute = (disputes: PropertyDispute[]) =>
	disputes.some((dispute) => isCatalogProperty(dispute.key));

export const isArticleSetting = (key: string) => key !== "title" && !isCatalogProperty(key);

export const hasArticleSettingsDispute = (disputes: PropertyDispute[]) =>
	disputes.some((dispute) => isArticleSetting(dispute.key));
