import type ApplicationCache from "@app/cache/ApplicationCache";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import { createEventEmitter, type Event, type UnsubscribeToken } from "@core/Event/EventEmitter";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import type Path from "@core/FileProvider/Path/Path";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type { GitMergeResultContent } from "@ext/git/actions/MergeConflictHandler/model/GitMergeResultContent";
import type { GcOptions, StorageStats } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import type DiffItemContent from "@ext/git/core/GitDiffItemCreator/DiffItemContent/DiffItemContent";
import MergeRequestCommands from "@ext/git/core/GitMergeRequest/logic/MergeRequestCommands";
import type GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import type { GitStatus } from "@ext/git/core/GitWatcher/model/GitStatus";
import type GitStash from "@ext/git/core/model/GitStash";
import type { GitVersion } from "@ext/git/core/model/GitVersion";
import RepositoryStateProvider, {
	type RepositoryState,
	type RepositoryUnreadableState,
} from "@ext/git/core/Repository/state/RepositoryState";
import ScopedCatalogs from "@ext/git/core/ScopedCatalogs/ScopedCatalogs";
import t from "@ext/localization/locale/translate";
import { Level, type ToSpan, trace } from "@ext/loggers/opentelemetry";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";
import type Storage from "@ext/storage/logic/Storage";
import type { FetchResult } from "@ext/storage/logic/Storage";
import GitAttributes from "../../../../logic/GitLfs/logic/GitAttributes";

export type Credentials = { data: SourceData };

export type RepositoryEvents = Event<"publish", { repo: Repository }> &
	Event<"checkout", { repo: Repository; branch: string }> &
	Event<"sync", { repo: Repository; isVersionChanged: boolean }> &
	Event<"fetch", { repo: Repository; force: boolean } & FetchResult> &
	Event<"merge", { targetBranch: string; sourceData: SourceData; beforeMergeCommit: GitVersion }>;

export type PublishOptions = (
	| {
			commitMessage: string;
			filesToPublish: Path[];
			onAdd?: () => void;
			onCommit?: () => void;
			onlyPush?: false;
	  }
	| {
			onlyPush: true;
	  }
) & {
	onPush?: () => void | Promise<void>;
	restoreIfFail?: boolean;
} & Credentials;

export type SyncOptions = Credentials & {
	onPull?: () => void;
	onPush?: () => void;
};

export type CheckoutOptions = Credentials & {
	branch: string;
	transferChanges?: boolean;
	onCheckout?: (branch: string) => void;
	force?: boolean;
	onPull?: () => void;
};

export type MergeOptions = Credentials & {
	targetBranch: string;
	deleteAfterMerge: boolean;
	validateMerge?: boolean;
	squash?: boolean;
	isMergeRequest?: boolean;
};

export type IsShouldSyncOptions = Credentials & { shouldFetch?: boolean; onFetch?: () => void; lockFetch?: boolean };

export type SyncResult = {
	mergeData: GitMergeResultContent[];
	isVersionChanged: boolean;
	before: GitVersion;
	after: GitVersion;
};

export default abstract class Repository implements ToSpan {
	protected _mergeRequests: MergeRequestCommands;
	protected _diffItemContent: DiffItemContent;
	protected _events = createEventEmitter<RepositoryEvents>();
	private _scopedCatalogs: ScopedCatalogs;
	private _storageFetchToken: UnsubscribeToken | undefined;

	constructor(
		protected _repoPath: Path,
		protected _fp: FileProvider,
		protected _gvc: GitVersionControl,
		protected _storage: Storage,
		cache: ApplicationCache,
		disableMergeRequests: boolean,
	) {
		this._scopedCatalogs = new ScopedCatalogs(this, cache);
		if (!this._fp || !this._repoPath) return;
		this._mergeRequests = new MergeRequestCommands(this._fp, this._repoPath, this, disableMergeRequests);
		this._forwardStorageFetch();
	}

	get path() {
		return this._repoPath;
	}

	get absolutePath() {
		return this._fp.rootPath.join(this._repoPath);
	}

	get scopedCatalogs(): ScopedCatalogs {
		return this._scopedCatalogs;
	}

	get diffItemContent(): DiffItemContent {
		return this._diffItemContent;
	}

	set diffItemContent(value: DiffItemContent) {
		this._diffItemContent = value;
	}

	get gvc(): GitVersionControl {
		return this._gvc;
	}

	get mergeRequests(): MergeRequestCommands {
		return this._mergeRequests;
	}

	get storage(): Storage {
		return this._storage;
	}

	get isBare(): boolean {
		return false;
	}

	get events() {
		return this._events;
	}

	subscribeFpEvents() {}

	unsubscribeEvents() {}

	pauseGitStaging() {}

	/** Waits for writes that have been made to reach the index. Only the working-copy repository stages. */
	async flushGitStaging(): Promise<void> {}

	async resumeGitStaging() {}

	update(repoPath: Path, gvc: GitVersionControl, storage: Storage, fp: FileProvider) {
		this._repoPath = repoPath;
		this._gvc = gvc;
		if (this._storageFetchToken) this._storage.events.off(this._storageFetchToken);
		this._storage = storage;
		this._fp = fp;
		this._forwardStorageFetch();
	}

	@trace({ level: Level.Full })
	async attributes(rootPath: Path = this._repoPath): Promise<GitAttributes> {
		return await GitAttributes.parse(this._fp, rootPath);
	}

	resetCachedStatus() {
		this.gvc?.resetCachedStatus();
	}

	/** Unlike `getState`, never recovers an interrupted operation: another tab or window may be running it. */
	async peekState(): Promise<RepositoryState | RepositoryUnreadableState> {
		if (!this._fp || !this._repoPath) return { value: "default" };
		return RepositoryStateProvider.readFromDisk(this._fp, this._repoPath);
	}

	async checkoutToDefaultBranch(data: SourceData, force: boolean): Promise<void> {
		const defaultBranch = await this.storage.getDefaultBranch(data);
		if (!defaultBranch) throw new DefaultError(t("git.branch.error.not-found.default"));
		await this.checkout({ data, branch: defaultBranch.toString(), force });
	}

	async gc(opts: GcOptions) {
		return this._gvc.gc(opts);
	}

	async lfsPrune() {
		return this._gvc.lfsPrune();
	}

	async storageStats(): Promise<StorageStats> {
		return this._gvc.storageStats();
	}

	async stash(doAddBeforeStash = true): Promise<GitStash> {
		const isWeb = getExecutingEnvironment() === "web";

		// In the browser nothing walks the working copy before a stash: the index is the list of
		// changes, and it is filled by the file provider's events, which are fired and not awaited. An
		// edit made a moment ago may still be on its way — and a stash that misses it leaves it to be
		// overwritten by whatever comes next.
		if (isWeb) await this.flushGitStaging();

		if (!isWeb) await this.gvc.add();
		const changes = await this.gvc.getChanges("index");
		if (!changes.length) return null;

		return this._gvc.stash(isWeb ? false : doAddBeforeStash);
	}

	abstract publish(opts: PublishOptions): Promise<void>;
	abstract sync(opts: SyncOptions): Promise<SyncResult>;
	abstract checkout(opts: CheckoutOptions): Promise<GitMergeResultContent[]>;
	abstract validateMerge(): Promise<void>;
	abstract merge(opts: MergeOptions): Promise<GitMergeResultContent[]>;
	abstract status(cached?: boolean): Promise<GitStatus[]>;
	abstract isShouldSync(opts: IsShouldSyncOptions): Promise<boolean>;
	abstract canSync(): Promise<boolean>;
	abstract deleteBranch(targetBranch: string, data: SourceData): Promise<void>;
	abstract getState(): Promise<RepositoryStateProvider>;
	abstract checkoutIfCurrentBranchNotExist(data: SourceData, force?: boolean): Promise<{ hasCheckout: boolean }>;

	toSpan() {
		return {
			path: this._repoPath.value,
		};
	}

	private _forwardStorageFetch() {
		this._storageFetchToken = this._storage?.events.on("fetch", ({ force, error, code, remoteHeadChanged }) =>
			this._events.emit("fetch", { repo: this, force, error, code, remoteHeadChanged }),
		);
	}
}
