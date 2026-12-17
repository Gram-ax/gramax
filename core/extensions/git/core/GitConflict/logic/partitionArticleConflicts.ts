import { CATEGORY_ROOT_FILENAME } from "@app/config/const";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import articleBody from "@core/FileStructue/articleBody";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import asyncUtils from "@core/utils/asyncUtils";
import itemAtItemPath from "@ext/articleProvider/logic/itemAtItemPath";
import readProviderArticles from "@ext/articleProvider/logic/readProviderArticles";
import { findMergeConflict } from "@ext/git/actions/MergeConflictHandler/logic/MergeConflictFinder";
import type {
	GitMergeResultArticleConflict,
	GitMergeResultContent,
} from "@ext/git/actions/MergeConflictHandler/model/GitMergeResultContent";
import type { ArticleEditParse } from "@ext/git/core/GitConflict/logic/articleEditParse";
import { collidingSiblingPath } from "@ext/git/core/GitConflict/logic/conflictSiblingPath";
import isIncomingDeletion from "@ext/git/core/GitConflict/logic/incomingDeletion";
import isMineDeletion from "@ext/git/core/GitConflict/logic/mineDeletion";
import { countUnresolvedGitConflicts } from "@ext/markdown/elements/gitConflict/edit/logic/containsGitConflict";

// A stash restores my untracked file over the incoming one without markers; the frozen sides still dispute it.
const hasEverySide = (file: GitMergeResultContent) => !!file.base && !!file.mineFallback && !!file.incoming;

const isArticleOrCategory = (item: { type?: ItemType } | null | undefined) =>
	item?.type === ItemType.article || item?.type === ItemType.category;

/**
 * How many decisions the article holds, or zero if it cannot hold any.
 *
 * Markers git wrote inside the property block count as one: the body has none, the block no longer
 * parses, and what became of the properties is the ingest's to say — only it has the frozen sides.
 */
const CATEGORY_INDEX_SUFFIX = `/${CATEGORY_ROOT_FILENAME}`;

const canResolveInArticle = async (file: GitMergeResultContent, catalog: ReadonlyCatalog, parse: ArticleEditParse) => {
	const collidingPath = collidingSiblingPath(file.path);
	if (collidingPath) {
		const expectedSiblingType = collidingPath.endsWith(CATEGORY_INDEX_SUFFIX)
			? ItemType.category
			: ItemType.article;
		if (
			(await itemAtItemPath(catalog, catalog.getItemRefPath(new Path(collidingPath))))?.type ===
			expectedSiblingType
		)
			return 0;
	}

	const item = await itemAtItemPath(catalog, catalog.getItemRefPath(new Path(file.path)));
	if (!isArticleOrCategory(item)) return isMineDeletion(file) && file.path.endsWith(".md") ? 1 : 0;

	// A deletion leaves the file whole and unmarked: what is disputed is the article itself.
	if (isIncomingDeletion(file) || isMineDeletion(file)) return 1;

	try {
		const inBody = countUnresolvedGitConflicts(await parse(item as Article, articleBody(file.content)));
		if (inBody > 0) return inBody;
		return findMergeConflict(file.content).length || hasEverySide(file) ? 1 : 0;
	} catch {
		return 0;
	}
};

const partitionArticleConflicts = async (
	files: GitMergeResultContent[],
	catalog: ReadonlyCatalog,
	parse: ArticleEditParse,
) => {
	await readProviderArticles(catalog);

	const inline: GitMergeResultArticleConflict[] = [];
	const fallback: GitMergeResultContent[] = [];
	const classified = await asyncUtils.mapAsync(files, async (file) => ({
		file,
		unresolvedCount: await canResolveInArticle(file, catalog, parse),
	}));

	for (const { file, unresolvedCount } of classified) {
		if (unresolvedCount > 0) inline.push({ ...file, unresolvedCount });
		else fallback.push(file);
	}

	return { inline, fallback };
};

export default partitionArticleConflicts;
