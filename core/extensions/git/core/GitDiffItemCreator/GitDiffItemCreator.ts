import type Path from "@core/FileProvider/Path/Path";
import { type CatalogSettingsFiles, getCatalogSettingsFiles } from "@core/FileStructue/Catalog/catalogSettingsFiles";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type FileStructure from "@core/FileStructue/FileStructure";
import { MarkdownExtension } from "@core/FileStructue/Item/ItemExtensions";
import type SitePresenter from "@core/SitePresenter/SitePresenter";
import schedulerYield from "@core-ui/utils/schedulerYield";
import readProviderArticles from "@ext/articleProvider/logic/readProviderArticles";
import type { DiffTree2TreeFile, DiffTree2TreeInfo } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import groupServiceFiles from "@ext/git/core/GitDiffItemCreator/groupServiceFiles";
import { partitionDiffFiles } from "@ext/git/core/GitDiffItemCreator/partitionDiffFiles";
import type GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import { getDiff } from "@ext/VersionControl/DiffHandler/DiffHandler";
import type {
	DiffFilePaths,
	DiffItem,
	DiffItemResourceCollection,
	DiffResource,
	WithMergeBase,
} from "@ext/VersionControl/model/Diff";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

export default abstract class GitDiffItemCreator {
	protected _gitVersionControl: GitVersionControl;
	private _mergeBase: string;

	constructor(
		protected _catalog: ReadonlyCatalog,
		protected _sp: SitePresenter,
		protected _fs: FileStructure,
	) {
		this._gitVersionControl = this._catalog.repo.gvc;
	}

	public getMergeBase(): string {
		return this._mergeBase;
	}

	public async getDiffItems(): Promise<DiffItemResourceCollection> {
		if (!this._gitVersionControl) return { items: [], resources: [] };

		await Promise.all(this._catalogsWithProviders().map(readProviderArticles));
		const files = await this._getChangedFiles();
		this._mergeBase = files.mergeBase;

		await schedulerYield();

		const { items, resources } = await this._resolveDiffItems(files.items, files.resources);

		await schedulerYield();

		if (resources.length === 0) return { items, resources: [] };

		const remainingResources = await this._assignResourcesToItems(resources, items);

		await schedulerYield();

		return { items, resources: groupServiceFiles(remainingResources, this._getSettingsFiles()) };
	}

	protected _getSettingsFiles(): CatalogSettingsFiles {
		return getCatalogSettingsFiles(this._catalog);
	}

	private async _resolveDiffItems(
		files: DiffTree2TreeFile[],
		resources: DiffTree2TreeFile[],
	): Promise<{ items: DiffItem[]; resources: DiffTree2TreeFile[] }> {
		const diffItems: DiffItem[] = [];

		for (let i = 0; i < files.length; i++) {
			const file = files[i];

			if (file.status === FileStatus.delete) {
				const oldDiffItem = await this._getOldDiffItem(file);
				if (!oldDiffItem) {
					resources.push(file);
					continue;
				}
				diffItems.push(oldDiffItem);
				continue;
			}

			const diffItem = await this._getNewOrModifiedDiffItem(file);

			if (!diffItem) {
				resources.push(file);
				continue;
			}

			diffItems.push(diffItem);

			if ((i + 1) % 10 === 0) {
				await schedulerYield();
			}
		}
		return { items: diffItems.filter(Boolean), resources };
	}

	protected _getDiffResource(file: DiffTree2TreeFile, parentPath: DiffFilePaths): DiffResource {
		return {
			parentPath,
			status: file.status,
			type: "resource",
			isChanged: true,
			filePath: this._getFilePath(file),
			title: file.path.nameWithExtension,
			added: file.added,
			deleted: file.deleted,
			isLfs: file.isLfs,
			size: file.size,
		};
	}

	protected async _getOldDiffItem(file: DiffTree2TreeFile): Promise<DiffItem> {
		return Promise.resolve({
			type: "item",
			status: FileStatus.delete,
			order: Number.MAX_SAFE_INTEGER,
			title: file.path.nameWithExtension,
			filePath: this._getFilePath(file),
			resources: [],
			isChanged: true,
			added: file.added,
			deleted: file.deleted,
			isLfs: file.isLfs,
			size: file.size,
		});
	}

	protected async _getChangedFiles(): Promise<
		WithMergeBase<{
			items: DiffTree2TreeFile[];
			resources: DiffTree2TreeFile[];
		}>
	> {
		const diff = await this._getDiffFiles();
		const { items, resources } = partitionDiffFiles(diff.files);

		return { items, resources, mergeBase: diff.mergeBase.toString() };
	}

	protected _getFilePath(file: DiffTree2TreeFile): DiffFilePaths {
		if (!file) return null;
		if (file.oldPath.value === file.path.value || !file.oldPath.value)
			return { path: file.path.value, oldPath: file.oldPath.value, hunks: [] };

		return {
			path: file.path.value,
			oldPath: file.oldPath.value,
			hunks: getDiff(file.oldPath.value, file.path.value, { words: false }).changes,
		};
	}

	/** The catalogs this creator asks who owns a path; a revision has its own, read from a commit. */
	protected _catalogsWithProviders(): ReadonlyCatalog[] {
		return [this._catalog];
	}

	protected _isMarkdown(path: Path) {
		return path.extension === MarkdownExtension;
	}

	protected abstract _getDiffFiles(): Promise<DiffTree2TreeInfo>;
	protected abstract _assignResourcesToItems(res: DiffTree2TreeFile[], items: DiffItem[]): Promise<DiffResource[]>;
	protected abstract _getNewOrModifiedDiffItem(files: DiffTree2TreeFile): Promise<DiffItem>;
}
