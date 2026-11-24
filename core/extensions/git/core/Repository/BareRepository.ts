import type ApplicationCache from "@app/cache/ApplicationCache";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import type Path from "@core/FileProvider/Path/Path";
import type { GitMergeResultContent } from "@ext/git/actions/MergeConflictHandler/model/GitMergeResultContent";
import type GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import type { GitStatus } from "@ext/git/core/GitWatcher/model/GitStatus";
// biome-ignore lint/style/useImportType: out of scope
import GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import Repository, {
	type CheckoutOptions,
	type SyncOptions,
	type SyncResult,
} from "@ext/git/core/Repository/Repository";
import RepositoryStateProvider from "@ext/git/core/Repository/state/RepositoryState";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";
import type Storage from "@ext/storage/logic/Storage";

export default class BareRepository extends Repository {
	private _state: RepositoryStateProvider;

	constructor(
		repoPath: Path,
		fp: FileProvider,
		gvc: GitVersionControl,
		storage: Storage,
		cache: ApplicationCache,
		disableMergeRequests: boolean = true,
	) {
		super(repoPath, fp, gvc, storage, cache, disableMergeRequests);
		this._state = new RepositoryStateProvider(this, this._repoPath, this._fp);
	}

	get isBare() {
		return true;
	}

	publish(): Promise<void> {
		throw new Error("Publishing is not supported for bare repositories.");
	}

	async sync(opts: SyncOptions): Promise<SyncResult> {
		const prevOid = await this.gvc.getCurrentVersion();
		await this._storage.fetch(opts.data);
		await this.checkoutIfCurrentBranchNotExist(opts.data);
		await this._storage.fetch(opts.data, true, false);
		this.gvc.update();
		const oid = await this.gvc.getCurrentVersion();
		const isVersionChanged = !prevOid.compare(oid);

		await this._events.emit("sync", {
			repo: this,
			isVersionChanged,
		});

		await this.gvc.checkChanges(prevOid, oid);

		return { mergeData: [], isVersionChanged, before: prevOid, after: oid };
	}

	status(): Promise<GitStatus[]> {
		return Promise.resolve([]);
	}

	async checkout(opts: CheckoutOptions): Promise<GitMergeResultContent[]> {
		const prev = await this.gvc.getCurrentVersion();
		await this.gvc.checkoutToBranch(opts.data as GitSourceData, opts.branch, opts.force);
		this.gvc.update();
		const newVersion = await this.gvc.getCurrentVersion();
		await this._events.emit("checkout", {
			repo: this,
			branch: opts.branch,
		});
		await this.gvc.checkChanges(prev, newVersion);
		return [];
	}

	validateMerge(): Promise<void> {
		return Promise.resolve();
	}

	merge(): never {
		throw new Error("Merging is not supported for bare repositories.");
	}

	async isShouldSync(): Promise<boolean> {
		return Promise.resolve(true);
	}

	canSync(): Promise<boolean> {
		return Promise.resolve(false);
	}

	deleteBranch(): never {
		throw new Error("Deleting branches is not supported for bare repositories.");
	}

	getState(): Promise<RepositoryStateProvider> {
		return Promise.resolve(this._state);
	}

	async checkoutIfCurrentBranchNotExist(data: SourceData, force?: boolean): Promise<{ hasCheckout: boolean }> {
		let existInRemote: boolean;
		try {
			existInRemote = !!(
				await this._gvc.getBranch(
					`${await this._storage.getRemoteName()}/${(await this._gvc.getCurrentBranch()).toString()}`,
				)
			).getData().remoteName;
		} catch {
			existInRemote = false;
		}
		if (existInRemote) {
			return { hasCheckout: false };
		}

		await this.checkoutToDefaultBranch(data, force);

		return { hasCheckout: true };
	}
}
