import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type FileStructure from "@core/FileStructue/FileStructure";
import type SitePresenter from "@core/SitePresenter/SitePresenter";
import type { ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import type { ArticlePageData } from "@core/SitePresenter/types/ArticlePage";
import { loadItemAtItemPath } from "@ext/articleProvider/logic/itemAtItemPath";
import type { TreeReadScope } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import convertScopeToCommitScope from "@ext/git/core/ScopedCatalogs/convertScopeToCommitScope";
import getScopedItemPath from "@ext/git/core/ScopedCatalogs/getScopedItemPath";

export default class ScopedPageData {
	constructor(
		private _fs: FileStructure,
		private _sp: SitePresenter,
	) {}

	async getArticlePageData(catalog: Catalog, articlePath: string, scope: TreeReadScope): Promise<ArticlePageData> {
		const commitScope = await convertScopeToCommitScope(scope, catalog.repo.gvc);
		const scopedCatalog = await catalog.repo.scopedCatalogs.getScopedCatalog(
			catalog.basePath,
			this._fs,
			commitScope,
		);

		const scopedArticle = await loadItemAtItemPath<Article>(
			scopedCatalog,
			getScopedItemPath(catalog, scopedCatalog, new Path(articlePath)),
		);
		// should be assert, by in DiffModeView rerenders. Fix DiffModeView to not rerender when scope changes.
		if (!scopedArticle) return null;

		return this._sp.getArticlePageData(scopedArticle, scopedCatalog);
	}

	async getCatalogPageData(catalog: Catalog, scope: TreeReadScope): Promise<ClientCatalogProps> {
		const commitScope = await convertScopeToCommitScope(scope, catalog.repo.gvc);
		const scopedCatalog = await catalog.repo.scopedCatalogs.getScopedCatalog(
			catalog.basePath,
			this._fs,
			commitScope,
		);

		return this._sp.serializeCatalogProps(scopedCatalog);
	}
}
