import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type { HealthcheckTarget } from "@ext/healthcheck/logic/Healthcheck";
import { isRootLanguageCategory } from "@ext/localization/core/catalogExt";

/**
 * Finds the articles behind file paths inside the catalog (as the publish panel sees them). Deleted,
 * unknown and non-article paths are skipped, and an article sent twice is kept once.
 */
export const resolveHealthcheckTargets = (catalog: Catalog, filePaths: unknown): HealthcheckTarget[] => {
	if (!Array.isArray(filePaths)) return [];
	const targets = new Map<Article, HealthcheckTarget>();
	for (const filePath of filePaths) {
		if (typeof filePath !== "string") continue;
		const item = catalog.findItemByItemPath<Article>(catalog.basePath.join(new Path(filePath)));
		if (item?.hasContent?.() && !targets.has(item)) targets.set(item, { item, filePath });
	}
	return [...targets.values()];
};

/** An item inside the category of a language other than the catalog's main one. */
const isLanguageCopy = (catalog: ReadonlyCatalog, item: Article): boolean => {
	const language = item.logicPath.split("/")[1];
	return (
		!!catalog.props.language &&
		language !== catalog.props.language &&
		(catalog.props.supportedLanguages ?? []).includes(language as never)
	);
};

/**
 * Read after parsing: an article without a frontmatter title takes it from its leading heading. A
 * number or a boolean in the frontmatter is a title too. Language roots and the catalog root have no
 * title of their own. A copy in another language without a title of its own shows its original's
 * title — Gramax treats it as untranslated and even leaves it out of the item list when the original
 * has a frontmatter title — so only the original can miss a title.
 */
export const isMissingTitle = (catalog: ReadonlyCatalog, item: Article): boolean => {
	if (String(item.props.title ?? "").trim()) return false;
	if (item === catalog.getRootCategory() || isRootLanguageCategory(catalog, item)) return false;
	if (isLanguageCopy(catalog, item)) return false;
	return true;
};
