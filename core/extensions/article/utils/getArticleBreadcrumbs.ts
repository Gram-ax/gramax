import type { Article } from "@core/FileStructue/Article/Article";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import { resolveRootCategory } from "@ext/localization/core/catalogExt";
import { getLang } from "@ext/serach/modulith/utils/getLang";

export interface ArticleBreadcrumbItem {
	title: string;
	url: string;
}

const getArticleBreadcrumbs = async (catalog: ReadonlyCatalog, article: Article): Promise<ArticleBreadcrumbItem[]> => {
	const lang = getLang(article.logicPath, catalog.props.language, catalog.props.supportedLanguages);
	const rootCategory = resolveRootCategory(catalog, catalog.props, lang === "none" ? undefined : lang);
	const breadcrumbs: ArticleBreadcrumbItem[] = [];

	let parent = article.parent;
	while (parent && parent !== rootCategory) {
		breadcrumbs.unshift({ title: parent.getTitle(), url: await catalog.getPathname(parent) });
		parent = parent.parent;
	}

	return breadcrumbs;
};

export default getArticleBreadcrumbs;
