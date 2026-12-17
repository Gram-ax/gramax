import type Application from "@app/types/Application";
import type MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article, ArticleProps } from "@core/FileStructue/Article/Article";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import { isLikelyLfsPointer } from "@core/GitLfs/logic/isLikelyLfsPointer";
import { decodeResource } from "@core/Resource/ResourceManager";
import type { LfsPointerPuller } from "@ext/static/logic/LfsPointerPuller";
import ZipFileProvider from "@ext/static/logic/ZipFileProvider";
import assert from "assert";
import crypto from "crypto-js";
import ChalkLogger from "../utils/ChalkLogger";
import CliUserError from "./CliUserError";
import fragmentBlockIds from "./fragmentBlockIds";
import type { DirectoryInfoBasic } from "./initialDataUtils/types";
import videoBlockPaths, { type ArticleFiles, videoOnlyFiles } from "./videoBlockPaths";

export type StaticFileProvider = Pick<FileProvider, "write" | "copy" | "mkdir" | "getItems">;

export interface StaticVideoFiles {
	/** Whether the build got the workspace file `from` at `to`. */
	copy(from: Path, to: Path): Promise<boolean>;
}

type CopyFileFunction = (from: Path, to: Path, fp?: StaticFileProvider) => Promise<void>;
export type CopyTemplatesFunction = (copyFile: CopyFileFunction) => Promise<string[]>;

/**
 * Sorts arrays for deterministic order to ensure consistent file hashes and cache-busting.
 * This prevents different build outputs for identical content due to iteration order variations.
 */
function sortForDeterministicOrder<T extends { ref?: { path: { value: string } } } | { value: string }>(
	items: T[],
	getSortKey: (item: T) => string,
): T[] {
	return [...items].sort((a, b) => getSortKey(a).localeCompare(getSortKey(b)));
}

interface DirectoryHelpers {
	copyFile: CopyFileFunction;
	copyFileFromWorkspace: CopyFileFunction;
	copyLogoFile: (logoProp: string, catalog: Catalog) => Promise<void>;
	copyVideo: CopyFileFunction;
}

class StaticContentCopier {
	constructor(
		private _fp: StaticFileProvider,
		private _app: Application,
		private _videos: StaticVideoFiles,
		private _lfs?: LfsPointerPuller,
	) {}

	private _initialized = true;
	private _wmPath!: string;
	private _directoryTree!: DirectoryInfoBasic;
	private _helpers!: DirectoryHelpers;
	private _folderPath: string;
	private _wfp: MountFileProvider;
	private _catalog!: Catalog;
	private _siteName!: string;
	private _targetDir!: Path;
	private _copiedVideos = new Set<string>();
	private _videoOnlyFiles = new Set<string>();
	private _catalogFiles = new Set<string>();

	/**
	 * Copies the catalog's files under `<siteRoot>/<siteName>` and records them in the directory tree
	 * under `siteName` too. The catalog may be a version (`docs~release-1.0`) that the site calls by
	 * its plain name — see `StaticSite`. `catalogFiles` are the catalog's files the site took, by their
	 * paths in the catalog as they are stored there.
	 */
	async copyCatalog(catalog: Catalog, siteRoot: Path, siteName: string) {
		this._initializeContext(catalog, siteRoot, siteName);
		const catalogItems = await this._parseAndValidateCatalogItems();
		const fragments = await this._fragments(catalogItems);
		const templates = await this._templates();
		this._videoOnlyFiles = videoOnlyFiles(
			(
				await Promise.all([...catalogItems, ...fragments, ...templates].map((item) => this._filesOf(item)))
			).filter((files) => files !== null),
		);

		await this._copyRootDirectoryAndLogos();
		const zipFilename = await this._createArticlesZip();
		await this._copyProviderArticles(fragments);
		// An article made from a template stores no body: the site fills it in from the template on read.
		await this._copyProviderArticles(templates);
		await this._copyIcons();
		await this._copyCatalogItemResources(catalogItems);

		return { zipFilename, catalogFiles: [...this._catalogFiles].sort() };
	}

	async copyWordTemplates(copyTemplate?: {
		copyWordTemplatesFunction?: CopyTemplatesFunction;
		copyPdfTemplatesFunction?: CopyTemplatesFunction;
	}) {
		assert(this._initialized);
		if (!copyTemplate) return { directoryTree: this._directoryTree };
		return {
			directoryTree: this._directoryTree,
			wordTemplates: await copyTemplate.copyWordTemplatesFunction(this._helpers.copyFile),
			pdfTemplates: await copyTemplate.copyPdfTemplatesFunction(this._helpers.copyFile),
		};
	}

	private _initializeContext(catalog: Catalog, siteRoot: Path, siteName: string) {
		this._initialized = true;
		this._wmPath = this._app.wm.current().path();
		this._directoryTree = { type: "dir", name: "docs", children: [] };
		this._catalog = catalog;
		this._siteName = siteName;
		this._targetDir = siteRoot;
		this._copiedVideos = new Set();
		this._catalogFiles = new Set();
		this._helpers = this._createDirectoryHelpers();
		this._folderPath = this._catalog.getRootCategory().folderPath.value;
		this._wfp = this._app.wm.current().getFileProvider();
	}

	private _createDirectoryHelpers(): DirectoryHelpers {
		const addToDirectoryTree = (path: string) => {
			const parts = path.split("/");
			let currentDir = this._directoryTree;
			for (let i = 0; i < parts.length - 1; i++) {
				let nextDir = currentDir.children.find(
					(child): child is DirectoryInfoBasic => child.type === "dir" && child.name === parts[i],
				);
				if (!nextDir) {
					nextDir = { type: "dir", name: parts[i], children: [] };
					currentDir.children.push(nextDir);
				}
				currentDir = nextDir;
			}
			currentDir.children.push({ type: "file", name: parts[parts.length - 1] });
		};

		const copyFile: CopyFileFunction = async (from, to, fp) => {
			const targetPath = fp ? to : this._targetDir.join(to);
			await (fp || this._fp).copy(from, targetPath);
			addToDirectoryTree(to.value);
		};

		// Reads go through the workspace provider instead of the disk: a version-scoped catalog
		// (`docs~release-2.0`) has no directory on disk at all -- its files live in the git tree the
		// workspace mounts under that name, and a disk copy of them lands as an empty file.
		const copyFileFromWorkspace: CopyFileFunction = async (from, to, fp) => {
			const read = await this._wfp.readAsBinary(from);
			// `readAsBinary` answers `undefined` for a file that is not there, and the disk copy this
			// replaced skipped a missing source silently (`DiskFileProvider._copyFile`). Keep that: a
			// catalog naming a logo or a resource it does not ship built before and must keep building.
			if (read === undefined) return;
			const content = this._lfs && isLikelyLfsPointer(read) ? await this._lfs.pull(from, read) : read;
			const targetPath = fp ? to : this._targetDir.join(to);
			await (fp || this._fp).write(targetPath, content);
			addToDirectoryTree(to.value);
			this._addCatalogFile(from);
		};

		const copyLogoFile = async (logoProp: string, catalog: Catalog) => {
			if (!catalog.props[logoProp]) return;
			await copyFileFromWorkspace(
				catalog.getRootCategoryDirectoryPath().join(new Path(catalog.props[logoProp])),
				new Path(this._siteName).join(new Path(catalog.props[logoProp])),
			);
		};

		const copyVideo: CopyFileFunction = async (from, to) => {
			if (this._copiedVideos.has(to.value)) return;
			this._copiedVideos.add(to.value);
			if (!(await this._wfp.exists(from))) {
				ChalkLogger.warn(`The catalog has no video ${from.value}: its page shows a placeholder`);
				return;
			}
			if (!(await this._videos.copy(from, this._targetDir.join(to)))) return;
			addToDirectoryTree(to.value);
			this._addCatalogFile(from);
		};

		return { copyFile, copyLogoFile, copyFileFromWorkspace, copyVideo };
	}

	// A file the catalog links to from outside its folder is not the catalog's, and no copy of it holds it.
	private _addCatalogFile(path: Path) {
		const inCatalog = this._catalog.basePath.subDirectory(path);
		if (inCatalog) this._catalogFiles.add(inCatalog.value);
	}

	private async _parseAndValidateCatalogItems() {
		const ctx = await this._app.contextFactory.fromWeb({ language: "" });
		const sp = this._app.sitePresenterFactory.fromContext(ctx);
		await sp.parseAllItems(this._catalog);

		const items = this._catalog.getContentItems();

		for (const i of items) {
			if (!(await i.parsedContent.read()))
				throw new CliUserError(`Failed to parse ${new Path(this._wmPath).join(i.ref.path).value}`);
		}
		return items;
	}

	private async _copyRootDirectoryAndLogos() {
		const docroot = this._catalog.getRootCategoryRef().path;
		if (await this._wfp.exists(docroot)) {
			await this._helpers.copyFileFromWorkspace(
				docroot,
				new Path(this._siteName).join(new Path(docroot.value.replace(this._folderPath, ""))),
			);
			await this._helpers.copyLogoFile("logo", this._catalog);
			await this._helpers.copyLogoFile("logo_dark", this._catalog);
		}
	}

	private async _createArticlesZip() {
		const zipFileProvider = await ZipFileProvider.create();

		const items = sortForDeterministicOrder(this._catalog.getItems(), (item) => item.ref.path.value);

		for (const item of items) {
			const itemPath = item.ref.path;
			const targetArticlePath = new Path(this._siteName).join(
				new Path(itemPath.value.replace(this._folderPath, "")),
			);
			await this._helpers.copyFileFromWorkspace(itemPath, targetArticlePath, zipFileProvider);
		}

		const fixedDate = new Date(2000, 0, 1); // 2000-01-01
		zipFileProvider.zip.forEach((_, file) => {
			file.date = fixedDate;
		});

		const buffer = await zipFileProvider.zip.generateAsync({
			type: "nodebuffer",
			compression: "DEFLATE",
			compressionOptions: { level: 9 },
		});

		const zipHash = crypto.MD5(buffer.toString("hex")).toString().substring(0, 8);
		const zipFilename = `${zipHash}.zip`;

		await this._fp.write(this._targetDir.join(new Path([this._siteName, zipFilename])), buffer);

		return zipFilename;
	}

	/** Only the fragments the articles show: the site of a section must not carry the text of the others. */
	private async _fragments(items: Article[]) {
		const shown = new Set<string>();
		for (const item of items) {
			const content = await item.parsedContent.read();
			for (const id of fragmentBlockIds(content.tree, this._catalog.name)) shown.add(id);
		}

		const fragments = await this._catalog.customProviders.fragmentProvider.getItems<Article<ArticleProps>>(true);
		return sortForDeterministicOrder(
			fragments.filter((fragment) => shown.has(fragment.ref.path.name)),
			(fragment) => fragment.ref.path.value,
		);
	}

	private async _templates() {
		const templates = await this._catalog.customProviders.templateProvider.getItems<Article<ArticleProps>>(true);
		return sortForDeterministicOrder(templates, (template) => template.ref.path.value);
	}

	/** Articles a provider keeps in `.gramax` (fragments, templates): the catalog's own items do not include them. */
	private async _copyProviderArticles(articles: Article[]) {
		for (const article of articles) {
			const path = article.ref.path;
			const targetPath = new Path(this._siteName).join(new Path(path.value.replace(this._folderPath, "")));
			await this._helpers.copyFileFromWorkspace(path, targetPath);

			await this._copyItemResources(article);
		}
	}

	private async _copyIcons() {
		const iconPaths = this._catalog.customProviders.iconProvider.getIconsPaths();
		const sortedIconPaths = sortForDeterministicOrder(iconPaths, (path) => path.value);

		for (const path of sortedIconPaths) {
			const targetPath = new Path(this._siteName).join(new Path(path.value.replace(this._folderPath, "")));
			await this._helpers.copyFileFromWorkspace(path, targetPath);
		}
	}

	private async _copyCatalogItemResources(items: Article[]) {
		const sortedItems = sortForDeterministicOrder(items, (item) => item.ref.path.value);
		for (const item of sortedItems) {
			await this._copyItemResources(item);
		}
	}

	private async _filesOf(
		item: Article,
		resolveStored = false,
	): Promise<(ArticleFiles & { stored: Map<string, Path> }) | null> {
		const resources = await item.parsedContent.read();
		if (!resources) return null;
		const rm = resources.parsedContext.getResourceManager();
		const relativeOf = (resource: string) => decodeResource(new Path(resource));
		const absolutePathOf = (resource: string) => rm.getAbsolutePath(relativeOf(resource));
		// The parse lists the article's comments among its files, and they hold their authors' names and emails.
		const commentsFile = this._catalog.customProviders.commentProvider.getFilePath(item.ref.path);
		const sorted = sortForDeterministicOrder(
			rm.resources.filter((resource) => !absolutePathOf(resource.value).compare(commentsFile)),
			(resource) => resource.value,
		);
		const stored = new Map<string, Path>();
		if (resolveStored) {
			for (const resource of sorted) {
				const found = await rm.resolveStored(resource);
				if (found) stored.set(absolutePathOf(resource.value).value, found.absolutePath);
			}
		}
		return {
			files: sorted.map((resource) => absolutePathOf(resource.value)),
			videos: new Set(videoBlockPaths(resources.tree).map((path) => absolutePathOf(path).value)),
			stored,
		};
	}

	private async _copyItemResources(item: Article) {
		const files = await this._filesOf(item, true);
		if (!files) return;

		for (const absolutePath of files.files) {
			// Written under the link's spelling, which the HTML points at, and read from wherever the file is stored:
			// the name may be in the other Unicode form, and both the build's disk and the web server compare bytes.
			const source = files.stored.get(absolutePath.value) ?? absolutePath;
			const targetPath = new Path(this._siteName).join(
				new Path(absolutePath.value.replace(this._folderPath, "")),
			);
			const copy = this._videoOnlyFiles.has(absolutePath.value)
				? this._helpers.copyVideo
				: this._helpers.copyFileFromWorkspace;
			await copy(source, targetPath);
		}
	}
}

export default StaticContentCopier;
