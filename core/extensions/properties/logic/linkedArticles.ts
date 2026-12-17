import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type { Parse } from "@core/Resource/fileReferrers";

export type Link = {
	title: string;
	pathname: string;
};

export const articleLink = async (catalog: ReadonlyCatalog, article: Article, parse: Parse): Promise<Link> => {
	if (!article.titleInFrontmatter && (article.isParseStale() || (await article.parsedContent.isNull()))) {
		await parse(article);
	}
	return { title: article.getTitle(), pathname: await catalog.getPathname(article) };
};

/** The articles of the catalog at `paths`, as the links panel shows them; a path to no article is left out. */
export const linkedArticles = async (catalog: ReadonlyCatalog, paths: string[], parse: Parse): Promise<Link[]> => {
	const links: Link[] = [];
	for (const path of paths) {
		const article = catalog.findItemByItemPath<Article>(new Path(path));
		if (article) links.push(await articleLink(catalog, article, parse));
	}
	return links;
};
