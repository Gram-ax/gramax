import { CATEGORY_ROOT_FILENAME, GRAMAX_DIRECTORY } from "@app/config/const";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import type { Workspace } from "@ext/workspace/Workspace";
import type ReadOnlyFileProvider from "../../../../../../logic/FileProvider/model/ReadOnlyFileProvider";
import Path from "../../../../../../logic/FileProvider/Path/Path";
import type { Catalog } from "../../../../../../logic/FileStructue/Catalog/Catalog";
import type ParserContext from "../../../../core/Parser/ParserContext/ParserContext";

interface LinkResult {
	href: string;
	hash: string;
	resourcePath: Path;
	isFile?: boolean;
	/** Where it points depends on which articles and catalogs there are, not only on the text: see `resolvesByTree`. */
	resolvedByTree?: boolean;
	local?: boolean;
}

const emptyResult = (href: string): LinkResult => ({
	href,
	resourcePath: null,
	hash: null,
});

class LinkCreator {
	isExternalLink(href: string): boolean {
		return !!(href?.match(/^[#?]/) || href?.match(/^\w+:/) || href?.startsWith("/api"));
	}

	async getLink(href: string, context: ParserContext): Promise<LinkResult> {
		if (this.isExternalLink(href) || !href) return emptyResult(href);
		if (!context.getCatalog()) return this._getDocumentLink(href);

		const hashAndPath = this._getHash(href);
		if (!hashAndPath) return emptyResult(href);

		const [, path, hash] = hashAndPath;

		const local = this._isInCurrentCatalog(path, context);
		const resolvedByTree = !local || !new Path(path).extension;
		const result = (await this._getLinkByPath(path, hash, context)) ?? this._buildFallbackLink(path, hash);
		return { ...result, resolvedByTree, local };
	}

	private _isInCurrentCatalog(path: string, context: ParserContext): boolean {
		const currentCatalog = context.getCatalog();
		const target = this._getHrefTarget(path, context.getArticle().ref.path, currentCatalog);
		return Boolean(currentCatalog.toCatalogRelativePath(target));
	}

	getLinkPath(rootPath: Path, mainPath: Path, href: string): Path {
		return rootPath.parentDirectoryPath.join(
			rootPath.parentDirectoryPath.subDirectory(rootPath).join(mainPath).join(new Path(href)),
		);
	}

	/** Workspace-relative path `href` points at, written in `articlePath` of the catalog at `catalogPath`. */
	getHrefPath(href: string, articlePath: Path, catalogPath: Path, docsPath: Path): Path {
		const rootPath = this._getArticleProviderRootPath(articlePath, catalogPath, docsPath);
		const currentArticleDir = rootPath.join(rootPath.subDirectory(articlePath.parentDirectoryPath));
		return currentArticleDir.join(new Path(href));
	}

	getLinkedCatalogName(
		href: string,
		articlePath: Path,
		catalog: ReadonlyCatalog,
		workspace: Workspace,
	): string | undefined {
		const target = this._getHrefTarget(href, articlePath, catalog);
		if (catalog.toCatalogRelativePath(target)) return catalog.name;
		return workspace.getBaseCatalogByPath(target)?.name;
	}

	/** A document outside a catalog links articles by their app address and its own files by `./` paths. */
	private _getDocumentLink(href: string): LinkResult {
		if (!href.startsWith("./")) return emptyResult(href);
		return { href, resourcePath: new Path(href), hash: null, isFile: true };
	}

	private _getHash(href: string): RegExpMatchArray {
		return href.match(/^(.+?)(#.+)?$/);
	}

	private _getArticleProviderRootPath(articlePath: Path, catalogPath: Path, docsPath: Path) {
		const isInDocsPath = articlePath.startsWith(docsPath);
		if (isInDocsPath) return docsPath;

		const gramaxPath = catalogPath.join(new Path(GRAMAX_DIRECTORY));
		const isInGramaxPath = articlePath.startsWith(gramaxPath);

		if (!isInGramaxPath) return docsPath;
		return catalogPath;
	}

	private _getHrefTarget(href: string, articlePath: Path, catalog: Catalog | ReadonlyCatalog): Path {
		const docsPath = catalog.getRootCategoryRef().path.parentDirectoryPath;
		return this.getHrefPath(href, articlePath, catalog.basePath, docsPath);
	}

	private async _getLinkByPath(path: string, hash: string, context: ParserContext): Promise<LinkResult> {
		const articlePath = context.getArticle().ref.path;
		const target = this._getHrefTarget(path, articlePath, context.getCatalog());
		const catalog = await this._getCatalogFromPath(target, context);
		if (!catalog) return null;

		if (path !== "./" && catalog.toCatalogRelativePath(target)?.value === "") {
			return { href: await catalog.getPathname(), resourcePath: new Path(path), hash };
		}

		const basePath = context.getBasePath().value;
		const articleExtension = articlePath.extension;
		const docsPath = catalog.getRootCategoryRef().path.parentDirectoryPath;

		const resolved = await this._resolveHrefPath(
			path,
			articlePath,
			articleExtension,
			docsPath,
			catalog,
			context.fp,
		);
		if (!resolved) return null;

		const { hrefPath, relativeHrefPath, resourcePath, isFile } = resolved;
		if (isFile || (hrefPath.extension && hrefPath.extension !== articleExtension)) {
			return this._buildFileLink(basePath, catalog.name, articlePath, relativeHrefPath, resourcePath, hash);
		}

		return this._buildArticleLink(hrefPath, articlePath, hash, catalog);
	}

	private async _resolveHrefPath(
		path: string,
		articlePath: Path,
		articleExtension: string,
		docsPath: Path,
		catalog: Catalog | ReadonlyCatalog,
		fp: ReadOnlyFileProvider,
	): Promise<{ hrefPath: Path; relativeHrefPath: Path; resourcePath: Path; isFile?: boolean }> {
		const rootPath = this._getArticleProviderRootPath(articlePath, catalog.basePath, docsPath);

		const currentArticleDir = articlePath.parentDirectoryPath;
		const absoluteHrefPath = currentArticleDir.join(new Path(path));
		let hrefPath = rootPath.subDirectory(absoluteHrefPath);
		if (!hrefPath) return null;

		let relativeHrefPath = articlePath.getRelativePath(absoluteHrefPath);
		const resourcePath = new Path(path);

		if (hrefPath.extension) {
			return { hrefPath: absoluteHrefPath, relativeHrefPath, resourcePath };
		}

		const testHrefPath = new Path(hrefPath.value);
		testHrefPath.extension = articleExtension;

		const testAbsoluteHrefPath = new Path(absoluteHrefPath.value);
		testAbsoluteHrefPath.extension = articleExtension;

		if (catalog.findItemByItemPath(testHrefPath)) {
			hrefPath.extension = articleExtension;
			resourcePath.extension = articleExtension;
			relativeHrefPath = articlePath.getRelativePath(absoluteHrefPath);
			return { hrefPath, relativeHrefPath, resourcePath };
		}

		if (catalog.findItemByItemPath(testAbsoluteHrefPath)) {
			hrefPath = testAbsoluteHrefPath;
			resourcePath.extension = articleExtension;
			relativeHrefPath = articlePath.getRelativePath(absoluteHrefPath);
			return { hrefPath, relativeHrefPath, resourcePath };
		}

		const testIndexHrefPath = new Path(hrefPath.value).join(new Path(CATEGORY_ROOT_FILENAME));
		const testAbsoluteIndexHrefPath = new Path(absoluteHrefPath.value).join(new Path(CATEGORY_ROOT_FILENAME));

		if (catalog.findItemByItemPath(testIndexHrefPath)) {
			hrefPath = testIndexHrefPath;
			relativeHrefPath = articlePath.getRelativePath(absoluteHrefPath.join(new Path(CATEGORY_ROOT_FILENAME)));
			return { hrefPath, relativeHrefPath, resourcePath };
		}

		if (catalog.findItemByItemPath(testAbsoluteIndexHrefPath)) {
			hrefPath = testAbsoluteIndexHrefPath;
			relativeHrefPath = articlePath.getRelativePath(absoluteHrefPath.join(new Path(CATEGORY_ROOT_FILENAME)));
			return { hrefPath, relativeHrefPath, resourcePath };
		}

		// No article, index or category matched the extensionless target. If it is an existing file
		// (LICENSE, Dockerfile, an attachment without a suffix, …), link to it as a downloadable file
		// instead of mis-resolving it to an article link (gh#675). Only a real file qualifies: a folder
		// registered as a resource would be deleted or moved whole along with the article.
		if (await this._isExistingFile(fp, absoluteHrefPath)) {
			return { hrefPath: absoluteHrefPath, relativeHrefPath, resourcePath, isFile: true };
		}

		// Only `./#heading` names no file. A missing neighbour is a broken link, not this article:
		// taking it for one rewrote the link on every save, and a reformat saves every article.
		if (path === "./") {
			return {
				hrefPath: articlePath,
				relativeHrefPath: new Path("./").join(new Path(articlePath.nameWithExtension)),
				resourcePath: new Path("./").join(new Path(articlePath.nameWithExtension)),
			};
		}

		return null;
	}

	private async _isExistingFile(fp: ReadOnlyFileProvider, path: Path): Promise<boolean> {
		if (!fp) return false;
		return (await fp.exists(path)) && !(await fp.isFolder(path));
	}

	private async _getCatalogFromPath(target: Path, context: ParserContext): Promise<Catalog | ReadonlyCatalog> {
		const currentCatalog = context.getCatalog();
		if (currentCatalog.toCatalogRelativePath(target)) return currentCatalog;

		const baseCatalog = context.getWorkspaceManager().current().getBaseCatalogByPath(target);

		if (!baseCatalog) return null;
		const catalog = await baseCatalog.upgrade("catalog", true);
		return catalog;
	}

	private _buildFileLink(
		basePath: string,
		catalogName: string,
		articlePath: Path,
		relativeHrefPath: Path,
		resourcePath: Path,
		hash: string,
	): LinkResult {
		const href = new ApiUrlCreator(basePath, catalogName, articlePath.value)
			.getArticleResource(relativeHrefPath.value)
			.toString();

		return { href, resourcePath, hash, isFile: true };
	}

	private async _buildArticleLink(
		hrefPath: Path,
		articlePath: Path,
		hash: string,
		catalog: Catalog | ReadonlyCatalog,
	): Promise<LinkResult> {
		const item = catalog.findItemByItemPath(hrefPath);
		if (!item) return null;

		const link = await catalog.getPathname(item);
		return {
			href: link || hrefPath?.stripExtension || "",
			resourcePath: articlePath.getRelativePath(item.ref.path),
			hash,
		};
	}

	private _buildFallbackLink(path: string, hash: string): LinkResult {
		const resourcePath = new Path(path);
		const href = path;
		return {
			href,
			resourcePath,
			hash,
		};
	}
}

const linkCreator = new LinkCreator();

export default linkCreator;
