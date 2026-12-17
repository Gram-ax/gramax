import type Path from "@core/FileProvider/Path/Path";
import type { Article, Content } from "@core/FileStructue/Article/Article";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type { TreeLinkTarget } from "@core/Link/LinkResourceManager";
import type { Parse } from "@core/Resource/fileReferrers";

/** What an article's parse tells about the others: where its links point, which fragments it shows. */
export interface ArticleLinks {
	/** Absolute paths, as `LinkManager.getAbsolutePath` gives them. */
	links: string[];
	fragments: string[];
	treeTargets?: TreeLinkTarget[];
}

/** The links a parse recorded for an article, while what it was parsed from is unchanged; `undefined` otherwise. */
export type CachedLinksOf = (article: Article) => Promise<ArticleLinks | undefined>;
export type CachedLinks = (catalog: ReadonlyCatalog) => Promise<CachedLinksOf>;

export const linksOfParse = (content: Content): ArticleLinks => {
	const linkManager = content.parsedContext.getLinkManager();
	return {
		links: [...new Set(linkManager.resources.map((link) => linkManager.getAbsolutePath(link).value))],
		fragments: [...content.parsedContext.fragment],
	};
};

const NO_LINKS: ArticleLinks = { links: [], fragments: [] };

/**
 * Keep local tree targets so a cache reader can resolve them again without parsing the article.
 * A cross-catalog target may need to load another catalog while this one is being loaded.
 */
export const lastingLinksOfParse = (content: Content | undefined): ArticleLinks | undefined => {
	if (!content) return NO_LINKS;
	const manager = content.parsedContext.getLinkManager();
	const links = linksOfParse(content);
	if (!manager.resolvedByTree) return links;
	return manager.treeTargets ? { ...links, treeTargets: manager.treeTargets } : undefined;
};

/**
 * Links between a catalog's articles, each article's taken from its parse in memory, else from the search's cache
 * of it, else from a parse made for the purpose: the answer of a parse of every article, without one.
 */
export default class ArticleRelations {
	private _cached: CachedLinks | undefined;

	/** Without it, as where there is no search, every article without a parse in memory is parsed. */
	cachedBy(cached: CachedLinks): void {
		this._cached = cached;
	}

	async linksOf(
		catalog: ReadonlyCatalog,
		articles: Article[],
		parse: Parse,
		keepPreMoveLinks = false,
	): Promise<Map<Article, ArticleLinks>> {
		const cachedOf = await this._cached?.(catalog);
		const found = new Map<Article, ArticleLinks>();
		// Each article asks the content cache through IPC: one after another, a large catalog waits on thousands.
		await articles.forEachAsync(async (article) => {
			found.set(article, await this._linksOfOne(article, cachedOf, parse, keepPreMoveLinks));
		});
		return found;
	}

	/** The articles linking to one of `paths`, of `articles` (the catalog's by default). */
	async linking(
		catalog: ReadonlyCatalog,
		paths: Set<string>,
		parse: Parse,
		articles = catalog.getContentItems(),
		keepPreMoveLinks = false,
	): Promise<Article[]> {
		const links = await this.linksOf(catalog, articles, parse, keepPreMoveLinks);
		return articles.filter((article) => links.get(article).links.some((link) => paths.has(link)));
	}

	backlinksOf(catalog: ReadonlyCatalog, path: Path, parse: Parse): Promise<Article[]> {
		return this.linking(catalog, new Set([path.value]), parse);
	}

	async showingFragment(catalog: ReadonlyCatalog, id: string, parse: Parse): Promise<Article[]> {
		const articles = catalog.getContentItems();
		const links = await this.linksOf(catalog, articles, parse);
		return articles.filter((article) => links.get(article).fragments.includes(id));
	}

	private async _linksOfOne(
		article: Article,
		cachedOf: CachedLinksOf | undefined,
		parse: Parse,
		keepPreMoveLinks: boolean,
	) {
		const parsed = await this._parsedLinks(article, keepPreMoveLinks);
		const known = parsed ?? (await cachedOf?.(article));
		if (known) return known;
		await parse(article);
		return (await this._parsedLinks(article)) ?? NO_LINKS;
	}

	/** A parse marked stale is one `parseContent` makes anew: its links are not the article's any more. */
	private _parsedLinks(article: Article, keepPreMoveLinks = true): Promise<ArticleLinks | undefined> {
		if (article.isParseStale()) return Promise.resolve(undefined);
		return article.parsedContent.read((content) => {
			if (!content) return;
			if (!keepPreMoveLinks && content.parsedContext.getLinkManager().resolvedByTree) {
				article.markParseStale();
				return;
			}
			return linksOfParse(content);
		});
	}
}
