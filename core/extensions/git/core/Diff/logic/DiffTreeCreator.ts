import { getExecutingEnvironment } from "@app/resolveModule/env";
import type ArticleParser from "@core/FileStructue/Article/ArticleParser";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type FileStructure from "@core/FileStructue/FileStructure";
import type SitePresenter from "@core/SitePresenter/SitePresenter";
import schedulerYield from "@core-ui/utils/schedulerYield";
import type { CommitScope, DiffCompareOptions, TreeReadScope } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import RevisionDiffItemCreator from "@ext/git/core/GitDiffItemCreator/RevisionDiffItemCreator";
import RevisionDiffPresenter, { type DiffTree } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import type GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import convertScopeToCommitScope from "@ext/git/core/ScopedCatalogs/convertScopeToCommitScope";
import Navigation from "@ext/navigation/catalog/main/logic/Navigation";

export default class DiffTreeCreator {
	private _gvc: GitVersionControl;
	private _mergeBase: string;

	constructor(
		private _articleParser: ArticleParser,
		private _fs: FileStructure,
		private _sp: SitePresenter,
		private _catalog: Catalog,
		private _oldScope: TreeReadScope,
		private _newScope?: TreeReadScope,
	) {
		this._gvc = this._catalog.repo?.gvc;
	}

	public getMergeBase(): string {
		return this._mergeBase;
	}

	async getDiffTree(): Promise<DiffTree> {
		await this._gitIndexAddInDesktop();

		await schedulerYield();

		const { oldCatalog, newCatalog, diffOpts } = await this._getScopedCatalogsAndDiffOpts();

		await schedulerYield();

		const gitDiffItemCreator = new RevisionDiffItemCreator(
			this._catalog,
			this._sp,
			this._fs,
			this._articleParser,
			diffOpts,
			oldCatalog,
			newCatalog,
		);

		const diffItems = await gitDiffItemCreator.getDiffItems();
		this._mergeBase = gitDiffItemCreator.getMergeBase();

		await schedulerYield();

		const nav = new Navigation();
		const diffTreePresenter = new RevisionDiffPresenter({
			diffItems,
			newRoot: newCatalog.basePath.value,
			oldRoot: oldCatalog.basePath.value,
			newItems: await nav.getCatalogNav(newCatalog, null),
			oldItems: await nav.getCatalogNav(oldCatalog, null),
		});

		await schedulerYield();

		return diffTreePresenter.present();
	}

	private async _gitIndexAddInDesktop() {
		const isWeb = getExecutingEnvironment() === "web";
		if (isWeb) return;

		// `repo.gvc` is built for any path, whether a repository lives there or not, so a non-null gvc
		// is no proof that `.git` exists: `add` on a catalog without one raised a bare libgit2 error
		// (class 6 / code 3) that reached the user as raw text. Same guard as `versionControl/statuses`.
		const repo = this._catalog.repo;
		if (!repo || repo instanceof BrokenRepository || !this._gvc) return;

		await this._gvc.add();
	}

	private async _getScopedCatalogsAndDiffOpts(): Promise<{
		oldCatalog: ReadonlyCatalog;
		newCatalog: ReadonlyCatalog;
		diffOpts: DiffCompareOptions;
	}> {
		const oldCommitScope = await convertScopeToCommitScope(this._oldScope, this._gvc);
		const newCommitScope = await convertScopeToCommitScope(this._newScope, this._gvc);

		if (!newCommitScope) {
			return {
				newCatalog: this._catalog,
				oldCatalog: await this._getCatalog(oldCommitScope),
				diffOpts: { type: "index", tree: oldCommitScope.commit },
			};
		}

		return {
			newCatalog: await this._getCatalog(newCommitScope),
			oldCatalog: await this._getCatalog(oldCommitScope),
			diffOpts: { type: "tree", new: newCommitScope.commit, old: oldCommitScope.commit },
		};
	}

	private async _getCatalog(commitScope: CommitScope): Promise<ReadonlyCatalog> {
		if (!commitScope) return this._catalog;
		return this._catalog.repo.scopedCatalogs.getScopedCatalog(this._catalog.basePath, this._fs, commitScope);
	}
}
