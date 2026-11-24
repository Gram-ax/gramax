import type { CatalogReadAlternative } from "@core/Api/middleware/CatalogReadMiddleware";
import type Query from "@core/Api/Query";
import Path from "@core/FileProvider/Path/Path";
import BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import type { ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";
import findResourceArticle, { type ResourceRequest } from "@ext/articleProvider/logic/findResourceArticle";

export const readResourceRequest = (q: Query): ResourceRequest => ({
	src: new Path(q.src),
	articlePath: new Path(q.articlePath),
	providerType: q.providerType as ArticleProviderType,
	scope: q.scope,
	host:
		q.hostCatalogName && q.hostArticlePath
			? { catalogName: q.hostCatalogName, articlePath: new Path(q.hostArticlePath) }
			: undefined,
});

export const resourceRequestQuery = ({ src, articlePath, providerType, scope, host }: ResourceRequest) => ({
	src: src.value,
	articlePath: articlePath.value,
	providerType,
	scope,
	hostCatalogName: host?.catalogName,
	hostArticlePath: host?.articlePath.value,
});

/**
 * The catalog read gate of a command that serves the files of one article: rights on that article, or on a host that
 * shows its fragment, are enough, and `findResourceArticle` decides it the same way the command's `do` does.
 */
export const servesReadableArticleResource =
	(readRequest: (q: Query) => ResourceRequest): CatalogReadAlternative =>
	async (app, ctx, req, unreadable) => {
		const query = req.query as Query;
		const catalogName = query?.catalogName;
		if (typeof catalogName !== "string" || !catalogName) return false;
		const named = BaseCatalog.parseName(catalogName).name;
		if (unreadable.some((catalog) => catalog.name !== named)) return false;

		const catalog = await app.wm.current().getCatalog(catalogName, ctx);
		if (!catalog) return false;
		return !("refused" in (await findResourceArticle(app, ctx, catalog, readRequest(query))));
	};
