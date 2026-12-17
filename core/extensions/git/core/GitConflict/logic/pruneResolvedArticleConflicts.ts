import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import { awaitPendingArticleWrite } from "@core/FileStructue/Article/pendingArticleWrite";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import asyncUtils from "@core/utils/asyncUtils";
import itemAtItemPath from "@ext/articleProvider/logic/itemAtItemPath";
import readProviderArticles from "@ext/articleProvider/logic/readProviderArticles";
import type { ArticleEditParse } from "@ext/git/core/GitConflict/logic/articleEditParse";
import isIncomingDeletion from "@ext/git/core/GitConflict/logic/incomingDeletion";
import { isFileConflict } from "@ext/git/core/GitConflict/logic/isOpenConflict";
import { openDisputes } from "@ext/git/core/GitConflict/logic/mergeProperties";
import isMineDeletion from "@ext/git/core/GitConflict/logic/mineDeletion";
import containsGitConflict from "@ext/markdown/elements/gitConflict/edit/logic/containsGitConflict";

const pruneResolvedArticleConflicts = async (catalog: ReadonlyCatalog, parse: ArticleEditParse) => {
	const conflictManifest = catalog.repo.conflictManifest;
	if (!conflictManifest) return;
	await readProviderArticles(catalog);
	const manifest = await conflictManifest.read();
	const checkedPaths = await asyncUtils.mapAsync(Object.entries(manifest.files), async ([path, conflict]) => {
		if (isFileConflict(conflict)) return null;
		if (openDisputes(conflict.properties).length > 0) return null;
		if (isIncomingDeletion(conflict) || isMineDeletion(conflict)) return null;
		// A record outlives the file it is about when the article is deleted or moved, and it keeps the
		// catalog marked as conflicted with nothing on screen to answer.
		if (!(await catalog.repo.fileProvider.exists(catalog.repo.path.join(new Path(path))))) return path;
		if (conflict.unresolvedCount === 0) return path;
		const item = await itemAtItemPath(catalog, catalog.getItemRefPath(new Path(path)));
		if (item?.type !== ItemType.article && item?.type !== ItemType.category) return null;
		try {
			const article = item as Article;
			await awaitPendingArticleWrite(catalog.name, article.ref.path.value);
			const tree = await parse(article, await article.getContent());
			return containsGitConflict(tree) ? null : path;
		} catch {
			return null;
		}
	});
	const resolvedPaths = checkedPaths.filter((path): path is string => path !== null);

	if (resolvedPaths.length > 0) await conflictManifest.apply({ resolved: resolvedPaths });
};

export default pruneResolvedArticleConflicts;
