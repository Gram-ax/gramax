import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type ArticleParser from "@core/FileStructue/Article/ArticleParser";
import { type CatalogSettingsFiles, getCatalogSettingsFiles } from "@core/FileStructue/Catalog/catalogSettingsFiles";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type FileStructure from "@core/FileStructue/FileStructure";
import type SitePresenter from "@core/SitePresenter/SitePresenter";
import schedulerYield from "@core-ui/utils/schedulerYield";
import itemAtItemPath from "@ext/articleProvider/logic/itemAtItemPath";
import providerOf from "@ext/articleProvider/logic/providerOf";
import type {
	DiffCompareOptions,
	DiffTree2TreeFile,
	DiffTree2TreeInfo,
} from "@ext/git/core/GitCommands/model/GitCommandsModel";
import {
	findCommentOwnerArticle,
	getArticleResourcePaths,
	parseArticleSafe,
	resourceUsageKey,
} from "@ext/git/core/GitDiffItemCreator/articleResourceUsage";
import GitDiffItemCreator from "@ext/git/core/GitDiffItemCreator/GitDiffItemCreator";
import resolveDiffConflictFiles from "@ext/git/core/GitDiffItemCreator/resolveDiffConflictFiles";
import type { DiffItem, DiffResource } from "@ext/VersionControl/model/Diff";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

type PathAssignees = Map<string, { article: Article; catalog: ReadonlyCatalog }>;
type ArticleWithCatalog = { article: Article; catalog: ReadonlyCatalog };

// An article a provider owns has no route, so its item is held by the path it came from instead.
const diffItemKey = (item: DiffItem) => item.logicPath ?? item.filePath.path;

export default class RevisionDiffItemCreator extends GitDiffItemCreator {
	private _fp: FileProvider;

	constructor(
		catalog: ReadonlyCatalog,
		sp: SitePresenter,
		fs: FileStructure,
		private _articleParser: ArticleParser,
		private _compareOptions: DiffCompareOptions,
		private _oldCatalog: ReadonlyCatalog,
		private _newCatalog: ReadonlyCatalog,
	) {
		super(catalog, sp, fs);
		this._fp = fs.fp;
	}

	protected async _assignResourcesToItems(
		resources: DiffTree2TreeFile[],
		diffItems: DiffItem[],
	): Promise<DiffResource[]> {
		const unassigneedResources = new Set<DiffResource>();
		const allResources = new Set<DiffResource>();
		const resourcePathAssignees: PathAssignees = new Map();

		const isAnyResourceDeletedOrRenamed = resources.some(
			(c) => c.status === FileStatus.delete || c.status === FileStatus.rename,
		);

		const articlesWithCatalogs = await this._getDiffArticles(isAnyResourceDeletedOrRenamed, diffItems);

		const { itemsByLogicPath, resourcePathSetByItem } = this._buildDiffItemsIndex(diffItems);

		const resourceUsageIndex = await this._buildResourceUsageIndex(articlesWithCatalogs);

		const pathnameCache = new Map<Article, string>();
		const getPathnameCached = async (catalog: ReadonlyCatalog, article: Article) => {
			const cached = pathnameCache.get(article);
			if (cached) return cached;
			const v = await catalog.getPathname(article);
			pathnameCache.set(article, v);
			return v;
		};

		for (let i = 0; i < resources.length; i++) {
			const resource = resources[i];
			let isResourceAssigned = false;

			const assignees = resourceUsageIndex.get(resourceUsageKey(resource.path.value));

			if (assignees && assignees.length > 0) {
				for (const { article, catalog } of assignees) {
					resourcePathAssignees.set(resource.path.value, { article, catalog });

					const parentPath = catalog.getRepositoryRelativePath(article.ref).value;

					const diffResource = this._getDiffResource(resource, {
						path: parentPath,
						oldPath: parentPath,
					});

					allResources.add(diffResource);

					const key = (await providerOf(catalog, article))
						? catalog.getRepositoryRelativePath(article.ref).value
						: await getPathnameCached(catalog, article);

					const candidates = itemsByLogicPath.get(key) ?? [];

					for (const diffItem of candidates) {
						const set = resourcePathSetByItem.get(diffItem)!;

						if (!set.has(diffResource.filePath.path)) {
							diffItem.resources.push(diffResource);
							set.add(diffResource.filePath.path);
							isResourceAssigned = true;
						}
					}

					if (!isResourceAssigned && resource.status !== FileStatus.delete) {
						isResourceAssigned = true;

						const item = await this._getNewOrModifiedDiffItemByArticle(
							this._getDiffFileByArticle(article, catalog),
							article,
							catalog,
							false,
							[diffResource],
						);

						diffItems.push(item);

						const set = new Set<string>([diffResource.filePath.path]);
						resourcePathSetByItem.set(item, set);

						const key = diffItemKey(item);
						const list = itemsByLogicPath.get(key);
						if (list) list.push(item);
						else itemsByLogicPath.set(key, [item]);
					}
				}
			}

			if (resource.status === FileStatus.rename) {
				const oldAssignees = resourceUsageIndex.get(resourceUsageKey(resource.oldPath.value));
				if (oldAssignees && oldAssignees.length > 0) {
					const { article, catalog } = oldAssignees[0];
					resourcePathAssignees.set(resource.oldPath.value, { article, catalog });
				}
			}

			if (!isResourceAssigned) {
				const unassigneedResource = this._getDiffResource(resource, { path: null, oldPath: null });
				const isAssigned = await this._assignUnassigneedComment(unassigneedResource, diffItems);
				if (!isAssigned) {
					unassigneedResources.add(unassigneedResource);
					allResources.add(unassigneedResource);
				}
			}

			if ((i + 1) % 5 === 0) await schedulerYield();
		}

		this._addOldParentPathToDiffResource(allResources, resourcePathAssignees);

		return Array.from(unassigneedResources);
	}

	private _buildDiffItemsIndex(diffItems: DiffItem[]) {
		const itemsByLogicPath = new Map<string, DiffItem[]>();
		const resourcePathSetByItem = new Map<DiffItem, Set<string>>();

		for (const item of diffItems) {
			const key = diffItemKey(item);
			const list = itemsByLogicPath.get(key);
			if (list) list.push(item);
			else itemsByLogicPath.set(key, [item]);

			const set = new Set<string>();
			for (const r of item.resources) set.add(r.filePath.path);
			resourcePathSetByItem.set(item, set);
		}

		return { itemsByLogicPath, resourcePathSetByItem };
	}

	private async _buildResourceUsageIndex(
		articlesWithCatalogs: ArticleWithCatalog[],
	): Promise<Map<string, ArticleWithCatalog[]>> {
		const resourceUsageIndex = new Map<string, ArticleWithCatalog[]>();

		for (const { article, catalog } of articlesWithCatalogs) {
			const resourcePaths = await getArticleResourcePaths(article, catalog);
			for (const resourcePath of resourcePaths) {
				const key = resourceUsageKey(resourcePath);
				const arr = resourceUsageIndex.get(key);
				if (arr) arr.push({ article, catalog });
				else resourceUsageIndex.set(key, [{ article, catalog }]);
			}
		}

		return resourceUsageIndex;
	}

	private async _assignUnassigneedComment(
		unassigneedResource: DiffResource,
		diffItems: DiffItem[],
	): Promise<boolean> {
		const owner = await findCommentOwnerArticle({
			commentPath: new Path(unassigneedResource.filePath.path),
			status: unassigneedResource.status,
			catalog: this._newCatalog,
			fp: this._fp,
			articleParser: this._articleParser,
		});
		if (!owner) return false;

		const diffItem = await this._getNewOrModifiedDiffItemByArticle(
			{
				added: 0,
				deleted: 0,
				path: new Path(owner.articlePath),
				oldPath: new Path(owner.articlePath),
				status: FileStatus.modified,
				isLfs: false,
				size: 0,
			},
			owner.article,
			this._newCatalog,
			false,
			[unassigneedResource],
		);
		unassigneedResource.parentPath.path = owner.articlePath;
		diffItems.push(diffItem);
		return true;
	}

	private _addOldParentPathToDiffResource(allResources: Set<DiffResource>, resourcePathAssignees: PathAssignees) {
		allResources.forEach((diffResource) => {
			if (diffResource.status !== FileStatus.rename) return;
			const oldPath = diffResource.filePath.oldPath;
			if (!resourcePathAssignees.has(oldPath)) return;
			const { article, catalog } = resourcePathAssignees.get(oldPath);
			diffResource.parentPath.oldPath = catalog.getRepositoryRelativePath(article.ref).value;
		});
	}

	protected async _getOldDiffItem(file: DiffTree2TreeFile): Promise<DiffItem> {
		if (!this._isMarkdown(file.path)) return null;

		const diffItem = await super._getOldDiffItem(file);
		const oldArticle = await itemAtItemPath<Article>(this._oldCatalog, this._oldCatalog.getItemRefPath(file.path));
		if (!oldArticle) return null;

		diffItem.provider = await providerOf(this._oldCatalog, oldArticle);
		diffItem.logicPath = diffItem.provider ? undefined : await this._oldCatalog.getPathname(oldArticle);
		diffItem.title = oldArticle.getTitle();

		return diffItem;
	}

	protected async _getNewOrModifiedDiffItem(file: DiffTree2TreeFile): Promise<DiffItem> {
		if (!this._isMarkdown(file.path)) return null;

		const newArticle = await itemAtItemPath<Article>(this._newCatalog, this._newCatalog.getItemRefPath(file.path));
		if (!newArticle) return null;

		return this._getNewOrModifiedDiffItemByArticle(file, newArticle, this._newCatalog, true, []);
	}

	/** A logo either revision's props name: a diff of a commit that replaced the logo keeps both files under the settings row. */
	protected override _getSettingsFiles(): CatalogSettingsFiles {
		const logos = [this._oldCatalog, this._newCatalog].flatMap((catalog) => getCatalogSettingsFiles(catalog).logos);
		return { ...getCatalogSettingsFiles(this._catalog), logos };
	}

	protected override _catalogsWithProviders(): ReadonlyCatalog[] {
		return [...new Set([this._catalog, this._oldCatalog, this._newCatalog])];
	}

	protected async _getDiffFiles(): Promise<DiffTree2TreeInfo> {
		const info = await this._gitVersionControl.diff({
			compare: { ...this._compareOptions },
			renames: true,
		});

		const files = await resolveDiffConflictFiles(
			this._catalog.repo,
			info.files,
			this._compareOptions.type !== "tree",
		);
		return { ...info, files };
	}

	private async _getNewOrModifiedDiffItemByArticle(
		file: DiffTree2TreeFile,
		article: Article,
		catalog: ReadonlyCatalog,
		isChanged: boolean,
		resources: DiffResource[] = [],
	): Promise<DiffItem> {
		const provider = await providerOf(catalog, article);
		return {
			type: "item",
			status: file.status,
			title: article.getTitle(),
			order: article.props.order,
			filePath: this._getFilePath(file),
			logicPath: provider ? undefined : await catalog.getPathname(article),
			provider,
			resources,
			isChanged,
			added: file?.added,
			deleted: file?.deleted,
			isLfs: file.isLfs,
			size: file.size,
		};
	}

	private _getDiffFileByArticle(article: Article, catalog: ReadonlyCatalog): DiffTree2TreeFile {
		return {
			path: catalog.getRepositoryRelativePath(article.ref),
			oldPath: catalog.getRepositoryRelativePath(article.ref),
			status: FileStatus.modified,
			added: 0,
			deleted: 0,
			isLfs: false,
			size: 0,
		};
	}

	private async _getDiffArticles(
		isAnyResourceDeletedOrRenamed: boolean,
		diffItems: DiffItem[],
	): Promise<ArticleWithCatalog[]> {
		const articles: ArticleWithCatalog[] = [];

		await diffItems.forEachAsync(async (item) => {
			const newArticle = await this._getArticleByRepPath(this._newCatalog, item.filePath.path);
			if (newArticle) articles.push({ article: newArticle, catalog: this._newCatalog });

			if (isAnyResourceDeletedOrRenamed) {
				const oldArticle = await this._getArticleByRepPath(this._oldCatalog, item.filePath.oldPath);
				if (oldArticle) articles.push({ article: oldArticle, catalog: this._oldCatalog });
			}
		});

		return articles;
	}

	private async _getArticleByRepPath(catalog: ReadonlyCatalog, path: string): Promise<Article> {
		const article = await itemAtItemPath<Article>(catalog, catalog.getItemRefPath(new Path(path)));
		if (!article) return null;
		return (await parseArticleSafe(article, catalog, this._articleParser)) ? article : null;
	}
}
