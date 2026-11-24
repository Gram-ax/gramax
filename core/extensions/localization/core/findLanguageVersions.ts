import type { Article } from "@core/FileStructue/Article/Article";
import type { ItemFilter } from "@core/FileStructue/Catalog/Catalog";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import { resolveRootCategory } from "@ext/localization/core/catalogExt";
import type { ContentLanguage } from "@ext/localization/core/model/Language";

export interface LanguageVersion {
	language: ContentLanguage;
	article: Article;
}

/** The article in every language of its catalog that has a version of it passing `filters`, its own language included. */
const findLanguageVersions = (catalog: ReadonlyCatalog, article: Article, filters: ItemFilter[]): LanguageVersion[] => {
	const { language: mainLanguage, supportedLanguages } = catalog.props;
	const rootPath = catalog.getRootCategory().logicPath;
	if (!mainLanguage || !article.logicPath.startsWith(`${rootPath}/`)) return [];

	const [head, ...rest] = article.logicPath.slice(rootPath.length + 1).split("/");
	const isTranslation = head !== mainLanguage && supportedLanguages.includes(head as ContentLanguage);
	const pathInLanguage = isTranslation ? rest : [head, ...rest];

	return supportedLanguages.flatMap((language) => {
		const root = resolveRootCategory(catalog, catalog.props, language);
		const logicPath = [rootPath, ...(language === mainLanguage ? [] : [language]), ...pathInLanguage].join("/");
		const version = root && catalog.findArticle(logicPath, filters, root);
		return version?.logicPath === logicPath ? [{ language, article: version }] : [];
	});
};

export default findLanguageVersions;
