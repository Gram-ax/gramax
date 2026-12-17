import { isNotFound } from "@core/FileProvider/DiskFileProvider/DFPIOError";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type ArticleParser from "@core/FileStructue/Article/ArticleParser";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import itemAtItemPath from "@ext/articleProvider/logic/itemAtItemPath";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

export type CommentOwner = {
	article: Article;
	articlePath: string;
};

export type FindCommentOwnerOptions = {
	commentPath: Path;
	status: FileStatus;
	catalog: ReadonlyCatalog;
	fp: FileProvider;
	articleParser: ArticleParser;
	resolveArticle?: (articleRepoPath: Path) => Promise<Article>;
};

// NFC on both sides: git holds names composed on macOS, while a link keeps the form it was written in.
export const resourceUsageKey = (path: string): string => path.normalize("NFC");

export const parseArticleSafe = async (
	article: Article,
	catalog: ReadonlyCatalog,
	articleParser: ArticleParser,
): Promise<boolean> => {
	if (!article) return false;
	try {
		await articleParser.parse(article, catalog);
		return true;
	} catch {
		return false;
	}
};

export const getArticleResourcePaths = async (article: Article, catalog: ReadonlyCatalog): Promise<string[]> => {
	const parsed = await article.parsedContent.read((p) => {
		if (!p) return null;
		return {
			paths: [...p.parsedContext.getResourceManager().resources, ...p.parsedContext.getLinkManager().resources],
			resourceManager: p.parsedContext.getResourceManager(),
		};
	});
	if (!parsed) return [];

	const { paths, resourceManager } = parsed;
	const rootCategoryPath = catalog.basePath;
	return paths.map((path) => {
		const absoluteResourcePath = resourceManager.getAbsolutePath(path);
		const itemResourcePath = rootCategoryPath.subDirectory(absoluteResourcePath) || absoluteResourcePath;
		return itemResourcePath.value;
	});
};

export const findCommentOwnerArticle = async ({
	commentPath,
	status,
	catalog,
	fp,
	articleParser,
	resolveArticle,
}: FindCommentOwnerOptions): Promise<CommentOwner | null> => {
	if (status === FileStatus.delete || !commentPath.value.endsWith(".comments.yaml")) return null;

	const probablyArticleName = commentPath.nameWithExtension.replace(/\.comments\.yaml$/, ".md");
	const probablyArticlePath = commentPath.value.replace(/\.comments\.yaml$/, ".md");
	const directoryPath = catalog.getItemRefPath(commentPath).parentDirectoryPath;

	const dir = await fp.readdir(directoryPath).catch((error) => {
		if (isNotFound(error)) return [] as string[];
		throw error;
	});
	if (!dir.includes(probablyArticleName)) return null;

	const articleRepoPath = new Path(probablyArticlePath);
	const article = resolveArticle
		? await resolveArticle(articleRepoPath)
		: await itemAtItemPath<Article>(catalog, catalog.getItemRefPath(articleRepoPath));
	if (!article) return null;

	if (!(await parseArticleSafe(article, catalog, articleParser))) return null;

	const usedPaths = await getArticleResourcePaths(article, catalog);
	const targetKey = resourceUsageKey(commentPath.value);
	const isReferenced = usedPaths.some((usedPath) => resourceUsageKey(usedPath) === targetKey);
	if (!isReferenced) return null;

	return { article, articlePath: probablyArticlePath };
};
