import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article, Content } from "@core/FileStructue/Article/Article";
import parseContent, { articleParserContext } from "@core/FileStructue/Article/parseContent";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type ResourceManager from "@core/Resource/ResourceManager";
import ArticleProvider, { type ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";
import { isVideoPath } from "@ext/markdown/elements/video/logic/videoFormats";

export interface ArticleFilesRef {
	catalogName: string;
	articlePath: Path;
	providerType?: ArticleProviderType;
}

export const articleFilesRefOf = (catalogName: string, articlePath: string, providerType: string): ArticleFilesRef => ({
	catalogName,
	articlePath: new Path(articlePath),
	providerType: providerType as ArticleProviderType,
});

export interface ArticleFiles {
	resourceManager: ResourceManager;
	videoFilePath: (src: Path) => Path | null;
}

/** `write` runs under the lock of the article's content, so no parse or save of the article runs meanwhile. */
const openArticleFiles = async (
	app: Pick<Application, "wm" | "parser" | "parserContextFactory">,
	ctx: Context,
	ref: ArticleFilesRef,
) => {
	const { parser, parserContextFactory, wm } = app;
	const workspace = wm.current();
	const catalog = await workspace.getCatalog(ref.catalogName, ctx);
	if (!catalog) return null;

	const fp = workspace.getFileProvider();
	const article = ref.providerType
		? await ArticleProvider.getProvider(catalog, ref.providerType).getArticle(ref.articlePath.value)
		: catalog.findItemByItemRef<Article>(fp.getItemRef(ref.articlePath));
	if (!article) return null;

	await parseContent(article, catalog, ctx, parser, parserContextFactory);
	const filesOf = (resourceManager: ResourceManager | undefined): ArticleFiles | null =>
		resourceManager
			? { resourceManager, videoFilePath: (src) => catalogVideoFilePath(catalog, resourceManager, src) }
			: null;

	const read = () => article.parsedContent.read((p) => filesOf(p?.parsedContext.getResourceManager()));
	// A rename of the article's folder drops its parse: the article's folder is then known only from a parse of its own.
	const parseInWrite = async (): Promise<Content> =>
		parser.parse(
			await article.getContent(),
			await articleParserContext(article, catalog, ctx, parserContextFactory),
		);
	const write = async <T>(use: (files: ArticleFiles) => Promise<T>): Promise<T | null> => {
		let result: T | null = null;
		await article.parsedContent.write(async (p) => {
			const files = filesOf((p ?? (await parseInWrite())).parsedContext.getResourceManager());
			if (files) result = await use(files);
			return p;
		});
		return result;
	};
	return { workspace, catalog, article, fp, read, write };
};

/** A path that leaves the catalog or goes into its repository would take whatever lies there along. */
export const catalogVideoFilePath = (
	catalog: Pick<ReadonlyCatalog, "basePath">,
	resourceManager: ResourceManager,
	src: Path,
): Path | null => {
	const path = resourceManager.getAbsolutePath(src);
	const inside = catalog.basePath.subDirectory(path)?.value;
	if (!inside) return null;
	const segments = inside.toLowerCase().split("/");
	if (segments.includes("..") || segments.includes(".git")) return null;
	return isVideoPath(path) ? path : null;
};

export default openArticleFiles;
