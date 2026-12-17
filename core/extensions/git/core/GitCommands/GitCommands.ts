import { getExecutingEnvironment } from "@app/resolveModule/env";
import type { RunningOperation } from "@app/resolveModule/rustcall/running";
import { createEventEmitter, type Event } from "@core/Event/EventEmitter";
import fixConflictLibgit2 from "@ext/git/actions/MergeConflictHandler/logic/FixConflictLibgit2";
import { GitAutoMerger } from "@ext/git/core/GitAutoMerger/GitAutoMerger";
import getGitError from "@ext/git/core/GitCommands/errors/logic/getGitError";
import getGitErrorText, { getGitErrorCode } from "@ext/git/core/GitCommands/errors/logic/getGitErrorText";
import type { Caller } from "@ext/git/core/GitCommands/errors/model/Caller";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import LibGit2Commands from "@ext/git/core/GitCommands/LibGit2Commands";
import type {
	CommitAuthorInfo,
	CommitRangeInfo,
	ConfigValue,
	MergeResult,
	StashInfo,
	UpstreamCountFileChanges,
} from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";
import getUrlFromGitStorageData from "@ext/git/core/GitStorage/utils/getUrlFromGitStorageData";
import type GitVersionData from "@ext/git/core/model/GitVersionData";
import t from "@ext/localization/locale/translate";
import { addEvent, Level, span, trace } from "@ext/loggers/opentelemetry";
import type { VersionControlInfo } from "@ext/VersionControl/model/VersionControlInfo";
import { splitScopedFolderPath } from "@ext/versioning/addScopeToPath";
import assert from "assert";
import MountFileProvider from "../../../../logic/FileProvider/MountFileProvider/MountFileProvider";
import type FileProvider from "../../../../logic/FileProvider/model/FileProvider";
import Path from "../../../../logic/FileProvider/Path/Path";
import type SourceData from "../../../storage/logic/SourceDataProvider/model/SourceData";
import type { FetchResult } from "../../../storage/logic/Storage";
import type { GitBranch } from "../GitBranch/GitBranch";
import type { GitStatus } from "../GitWatcher/model/GitStatus";
import type GitSourceData from "../model/GitSourceData.schema";
import GitStash from "../model/GitStash";
import type GitStorageData from "../model/GitStorageData";
import { GitVersion } from "../model/GitVersion";
import GitError from "./errors/GitError";
import { healthcheckEvents } from "./errors/HealthcheckEvents";
import { isBrokenRepositoryError, LibGit2Error } from "./errors/LibGit2Error";
import type GitCommandsModel from "./model/GitCommandsModel";
import type {
	CancelToken,
	DiffConfig,
	DiffTree2TreeInfo,
	DirEntry,
	DirStat,
	FileStat,
	GcOptions,
	GetCommitInfoOpts,
	LfsObjectFile,
	MergeOptions,
	RefInfo,
	RemoteProgress,
	ResetOptions,
	StorageStats,
	TreeReadScope,
} from "./model/GitCommandsModel";

export type GitCommandsEvents = Event<"fetch", { commands: GitCommands; force: boolean } & FetchResult>;

export type CloneOptions = {
	branch?: string;
	depth?: number;
	isBare?: boolean;
	onProgress?: (progress: RemoteProgress) => void;
	allowNonEmptyDir?: boolean;
	skipLfsPull?: boolean;
};

const isMoved = (before: string | null, after: string | null): boolean => !!before && !!after && before !== after;

const withoutTrailingSeparator = (path: string): string => path.replace(/[\\/]+$/, "");

export class GitCommands {
	private _impl: GitCommandsModel;
	private _events = createEventEmitter<GitCommandsEvents>();
	private _autoMerger: GitAutoMerger;
	private _defaultBranchName: string | undefined;
	private _defaultBranchLookupFailed = false;

	constructor(
		private _fp: FileProvider,
		private _repoPath: Path,
	) {
		this._impl = new LibGit2Commands(this._fp.rootPath.join(_repoPath));
		this._autoMerger = new GitAutoMerger(this._fp, this, _repoPath);
	}

	get repoPath() {
		return this._repoPath;
	}

	get absoluteRepoPath(): Path {
		return this._fp.rootPath.join(this._repoPath);
	}

	get events() {
		return this._events;
	}

	inner() {
		return this._impl;
	}

	isInit(): Promise<boolean> {
		try {
			return this._impl.isInit();
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	async isBare(): Promise<boolean> {
		try {
			return await this._impl.isBare();
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	hasRemote(): Promise<boolean> {
		try {
			return this._impl.hasRemote();
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	async init(data: SourceData) {
		try {
			await this._impl.init(data);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	@trace({ level: Level.Internal })
	async addRemote(data: GitStorageData) {
		const url = getUrlFromGitStorageData(data, true);
		try {
			await this._impl.addRemote(url);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value, remoteUrl: url });
		}
		await this.push(data.source);
	}

	/** Only a failure that proves the repository broken sends the catalog to recovery; a busy one is just thrown. */
	private async _branchNotFound(cause: Error): Promise<GitError> {
		const repositoryBroken = isBrokenRepositoryError(cause);
		const error = new GitError(
			GitErrorCode.CurrentBranchNotFoundError,
			cause,
			{ repositoryPath: this._repoPath.value, repositoryBroken },
			"branch",
		);
		if (repositoryBroken) {
			const repoPath = this._fp.rootPath.join(this._repoPath).value;
			await healthcheckEvents.emit("healthcheck-failed", { repoPath, error });
		}
		return error;
	}

	@trace({ level: Level.Full })
	async getCurrentBranch(data?: GitSourceData): Promise<GitBranch> {
		try {
			return await this._impl.getCurrentBranch(data);
		} catch (err) {
			throw await this._branchNotFound(err);
		}
	}

	@trace({ level: Level.Full })
	async getCurrentBranchName(): Promise<string> {
		try {
			return await this._impl.getCurrentBranchName();
		} catch (err) {
			throw await this._branchNotFound(err);
		}
	}

	@trace({ level: Level.Full })
	async getAllBranches(): Promise<GitBranch[]> {
		let branches: GitBranch[];
		try {
			branches = await this._impl.getAllBranches();
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
		return branches
			.filter((b) => !b.getData().name.includes("HEAD"))
			.sort(
				(a, b) =>
					new Date(b.getData().lastCommitModify).getTime() - new Date(a.getData().lastCommitModify).getTime(),
			);
	}

	@trace({ level: Level.Full })
	async getDefaultBranch(source: SourceData): Promise<GitBranch | null> {
		try {
			return await this._impl.getDefaultBranch(source);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	@trace({ level: Level.Full })
	async getBranch(branchName: string): Promise<GitBranch> {
		try {
			return await this._impl.getBranch(branchName);
		} catch (e) {
			// libgit2 reports a missing branch by throwing, never with an empty result.
			throw new GitError(
				GitErrorCode.NotFoundError,
				e,
				{ repositoryPath: this._repoPath.value, what: branchName },
				"branch",
			);
		}
	}

	@trace({ level: Level.Full })
	async getRemoteBranchName(name: string, data?: GitSourceData): Promise<string> {
		try {
			return await this._impl.getRemoteBranchName(name, data);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value, branchName: name });
		}
	}

	@trace({ level: Level.Full })
	async getCommitHash(ref = "HEAD"): Promise<GitVersion> {
		try {
			return await this._impl.getCommitHash(ref);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	@trace({ level: Level.Full })
	async getHeadCommit(ref: GitBranch | string = "HEAD"): Promise<GitVersion> {
		try {
			return this._impl.getHeadCommit(ref.toString());
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value, branchName: ref.toString() });
		}
	}

	@trace({ level: Level.Internal })
	async createNewBranch(newBranchName: string) {
		try {
			await this._impl.newBranch(newBranchName);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value, branchName: newBranchName }, "branch");
		}
	}

	@trace({ level: Level.Internal })
	async deleteBranch(branchName: GitBranch | string, remote?: boolean, data?: GitSourceData): Promise<void> {
		const currentBranch = await this.getCurrentBranch();
		if (
			branchName.toString() === currentBranch.toString() ||
			branchName.toString() === currentBranch.getData().remoteName
		) {
			throw new GitError(GitErrorCode.DeleteCurrentBranch, null, {
				repositoryPath: this._repoPath.value,
			});
		}
		try {
			await this._impl.deleteBranch(branchName.toString(), remote, data);
		} catch (e) {
			throw getGitError(
				e,
				{ repositoryPath: this._repoPath.value, branchName: branchName.toString() },
				"deleteBranch",
			);
		}
	}

	@trace({ level: Level.Full })
	async getCommitAuthors(pathspecs?: string[]): Promise<CommitAuthorInfo[]> {
		return this._impl.getCommitAuthors(pathspecs);
	}

	@trace({ level: Level.Full })
	async getCommitRange(pathspecs?: string[]): Promise<CommitRangeInfo | null> {
		return this._impl.getCommitRange(pathspecs);
	}

	@trace({ level: Level.Internal })
	async setHead(refname: string) {
		try {
			return await this._impl.setHead(refname);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	@trace({ level: Level.Internal })
	async checkout(
		data: GitSourceData,
		ref: GitVersion | GitBranch | string,
		{ force, caller }: { force?: boolean; caller?: Caller } = {},
	): Promise<void> {
		try {
			await this.getBranch(ref.toString());
		} catch (e) {
			throw new GitError(
				GitErrorCode.NotFoundError,
				e,
				{ repositoryPath: this._repoPath.value, what: ref.toString() },
				"checkout",
			);
		}

		try {
			await this._impl.checkout(data, ref.toString(), force);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value }, caller ?? "checkout");
		}
	}

	@trace({ level: Level.Internal })
	async clone(url: string, source: GitSourceData, cancelToken: CancelToken, opts: CloneOptions = {}): Promise<void> {
		const newUrl = url.endsWith(".git") ? url : `${url}.git`;

		if (
			!opts.allowNonEmptyDir &&
			(await this._fp.exists(this._repoPath)) &&
			(await this._fp.readdir(this._repoPath)).length > 0
		) {
			throw new GitError(
				GitErrorCode.AlreadyExistsError,
				null,
				{ repositoryPath: this._repoPath.value },
				"clone",
			);
		}

		try {
			await this._impl.clone(
				newUrl,
				source,
				cancelToken,
				opts.branch,
				opts.depth,
				opts.isBare,
				opts.allowNonEmptyDir,
				opts.skipLfsPull,
				opts.onProgress,
			);
		} catch (e) {
			throw new GitError(
				e instanceof GitError ? e.props.errorCode : GitErrorCode.CloneError,
				e instanceof GitError ? e.cause || e : e,
				{ repositoryPath: this._repoPath.value, remoteUrl: newUrl, branchName: opts.branch },
				"clone",
			);
		}
	}

	@trace({ level: Level.Internal })
	async recover(
		data: GitSourceData,
		cancelToken: CancelToken,
		onProgress: (progress: RemoteProgress) => void,
	): Promise<void> {
		return await this._impl.recover(data, cancelToken, onProgress);
	}

	@trace({ level: Level.Internal })
	async cancel(cancelToken: CancelToken): Promise<boolean> {
		return await this._impl.cancel(cancelToken);
	}

	/** The calls the desktop backend is still running, of this repository and of any other. */
	@trace({ level: Level.Full })
	listRunning(): Promise<RunningOperation[]> {
		return this._impl.listRunning();
	}

	/** A running call names its repository by the path this repository's own calls send. */
	isRunningHere(operation: RunningOperation): boolean {
		return withoutTrailingSeparator(operation.repoPath) === withoutTrailingSeparator(this.absoluteRepoPath.value);
	}

	/** Follows a push from {@link listRunning} to its end; it fails the way {@link push} fails. */
	@trace({ level: Level.Internal })
	async followRunningPush(
		operation: RunningOperation,
		onProgress: (progress: RemoteProgress) => void,
	): Promise<boolean> {
		try {
			return await this._impl.attachRunning(operation, onProgress);
		} catch (e) {
			const origin = await this.getRemoteUrl();
			throw getGitError(e, { repositoryPath: this._repoPath.value, remoteUrl: origin }, "push");
		}
	}

	/** Follows a clone or a recovery from {@link listRunning} to its end; it fails the way its own call fails. */
	@trace({ level: Level.Internal })
	async followRunningClone(
		operation: RunningOperation,
		onProgress: (progress: RemoteProgress) => void,
	): Promise<boolean> {
		try {
			return await this._impl.attachRunning(operation, onProgress);
		} catch (e) {
			if (operation.kind === "recover") throw e;
			throw getGitError(e, { repositoryPath: this._repoPath.value }, "clone");
		}
	}

	@trace({ level: Level.Internal })
	async add(filePaths?: Path[], force = false): Promise<void> {
		try {
			return await this._impl.add(filePaths, force);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	@trace({ level: Level.Internal })
	async pullLfsObjects(
		data: GitSourceData,
		paths: Path[],
		checkout: boolean,
		cancelToken: CancelToken,
		scope?: TreeReadScope,
	): Promise<void> {
		try {
			return await this._impl.pullLfsObjects(
				data,
				paths.map((p) => p.value),
				checkout,
				cancelToken,
				scope,
			);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	@trace({ level: Level.Internal })
	async lfsObjectFile(
		data: GitSourceData,
		path: Path,
		cancelToken: CancelToken,
		scope?: TreeReadScope,
	): Promise<LfsObjectFile | null> {
		try {
			return await this._impl.lfsObjectFile(data, path.value, cancelToken, scope);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	@trace({ level: Level.Internal })
	async reset(opts: ResetOptions): Promise<void> {
		try {
			return await this._impl.reset(opts);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	@trace({ level: Level.Internal })
	async stash(): Promise<GitStash> {
		const res = await this._impl.stash();
		return res && new GitStash(res);
	}

	@trace({ level: Level.Internal })
	async applyStash(stashOid: GitStash, againstIndex = false): Promise<MergeResult> {
		const res = againstIndex
			? await this._impl.restoreStash(stashOid.toString())
			: await this._impl.applyStash(stashOid.toString());

		const fixedConflict = await fixConflictLibgit2(
			res,
			this._fp,
			this._repoPath,
			this,
			await this.getHeadCommit(),
			stashOid,
		);

		return await this._autoMerger.merge(fixedConflict);
	}

	@trace({ level: Level.Internal })
	async listStashes(): Promise<StashInfo[]> {
		return this._impl.listStashes();
	}

	@trace({ level: Level.Internal })
	async deleteStash(stashHash: GitStash): Promise<void> {
		try {
			return await this._impl.deleteStash(stashHash.toString());
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	@trace({ level: Level.Full })
	async stashParent(stashOid: GitStash): Promise<GitVersion> {
		try {
			return await this._impl.stashParent(stashOid.toString());
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	@trace({ level: Level.Full })
	async getUpstreamRef(): Promise<string> {
		const remoteBranchName = (await this.getCurrentBranch()).getData().remoteName?.replace("origin/", "");
		if (!remoteBranchName) return null;
		return `${await this.getRemoteName()}/${remoteBranchName}`;
	}

	@trace({ level: Level.Internal })
	async pull(data: GitSourceData): Promise<MergeResult> {
		try {
			await this.fetch(data);
			const upstreamRef = await this.getUpstreamRef();
			if (!upstreamRef) return [];

			return await this._merge(data, { theirs: upstreamRef });
		} catch (e) {
			throw e.props ? e : getGitError(e, { repositoryPath: this._repoPath.value }, "pull");
		}
	}

	@trace({ level: Level.Internal })
	async push(
		data: GitSourceData,
		cancelToken?: CancelToken,
		onProgress?: (progress: RemoteProgress) => void,
	): Promise<void> {
		try {
			await this._impl.push(data, cancelToken, onProgress);
		} catch (e) {
			const origin = await this.getRemoteUrl();
			throw getGitError(e, { repositoryPath: this._repoPath.value, remoteUrl: origin }, "push");
		}
	}

	@trace({ level: Level.Internal })
	async fetch(data: GitSourceData, force = false, lock = true): Promise<void> {
		const knownHead = await this._getRecordedRemoteHeadRef(force);
		const knownHeadBefore = await this._getOid(knownHead);
		const heads = knownHead || !this._mayAskRemoteForDefaultBranch() ? null : await this._snapshotHeads(force);
		try {
			await this._impl.fetch(data, force, lock);
		} catch (e) {
			const origin = await this.getRemoteUrl();
			const error = getGitError(e, { repositoryPath: this._repoPath.value, remoteUrl: origin }, "fetch");
			const text = getGitErrorText(error, t("git.error.http.message"));
			// The refs may have moved before the failure (LFS objects are pulled after them).
			const remoteHeadChanged = isMoved(knownHeadBefore, await this._getOid(knownHead));
			await this._emitFetch({ force, error: text, code: getGitErrorCode(error), remoteHeadChanged });
			throw error;
		}
		const remoteHead = knownHead ?? (await this._askRemoteForHeadRef(data, force));
		const remoteHeadBefore = knownHead ? knownHeadBefore : (heads?.get(remoteHead) ?? null);
		const remoteHeadAfter = await this._getOid(remoteHead);
		// The remote renamed its default branch and the fetch pruned the old one: resolve it anew next time.
		if (remoteHead && !remoteHeadAfter) this._defaultBranchName = undefined;
		await this._emitFetch({ force, remoteHeadChanged: isMoved(remoteHeadBefore, remoteHeadAfter) });
	}

	@trace({ level: Level.Internal })
	async merge(data: GitSourceData, opts: MergeOptions): Promise<MergeResult> {
		try {
			return await this._merge(data, opts);
		} catch (e) {
			throw e instanceof GitError ? e : getGitError(e, { repositoryPath: this._repoPath.value }, "merge");
		}
	}

	private async _merge(data: GitSourceData, opts: MergeOptions): Promise<MergeResult> {
		assert(opts, "merge opts is required");
		assert(opts.theirs, "opts.theirs is required");

		// No checkout after a clean merge: the merge writes out the paths it changed itself
		// (`crates/git/src/actions/merge.rs`). The forced checkout that used to stand here rewrote the
		// whole catalog to deliver the same result, and paid a full pass over the working copy for it.
		const mergeResult = await this._impl.merge(data, opts);

		const fixedConflict = await fixConflictLibgit2(
			mergeResult,
			this._fp,
			this._repoPath,
			this,
			await this.getHeadCommit(),
			await this.getHeadCommit(opts.theirs),
		);

		return await this._autoMerger.merge(fixedConflict);
	}

	@trace({ level: Level.Full })
	async formatMergeMessage(data: SourceData, opts: MergeOptions): Promise<string> {
		assert(opts, "merge opts is required");
		assert(opts.theirs, "opts.theirs is required");
		return await this._impl.formatMergeMessage(data, opts);
	}

	@trace({ level: Level.Internal })
	async commit(
		message: string,
		data: SourceData,
		parents?: (string | GitBranch)[],
		files?: Path[],
	): Promise<GitVersion> {
		try {
			return await this._impl.commit(
				message,
				data,
				parents?.map((x) => x.toString()),
				files?.map((x) => x.value),
			);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value }, "commit");
		}
	}

	@trace({ level: Level.Full })
	async status(
		type: "index" | "workdir" = "workdir",
		withStats = false,
		withArticleConflicts = false,
	): Promise<GitStatus[]> {
		try {
			return await this._impl.status(type, withStats, withArticleConflicts);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	@trace({ level: Level.Full })
	async fileStatus(filePath: Path): Promise<GitStatus> {
		try {
			return await this._impl.fileStatus(filePath);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	/**
	 * @deprecated use GitTreeFileProvider instead
	 */
	@trace({ level: Level.Full })
	async showFileContent(filePath: Path, ref?: GitVersion | GitStash): Promise<string> {
		try {
			return await this._impl.showFileContent(filePath, ref);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	@trace({ level: Level.Full })
	async getFileHistory(filePath: Path, offset = 0, limit = 15): Promise<VersionControlInfo[]> {
		try {
			return await this._impl.getFileHistory(filePath, offset, limit);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	@trace({ level: Level.Full })
	async getRemoteUrl(): Promise<string> {
		try {
			return await this._impl.getRemoteUrl();
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	@trace({ level: Level.Full })
	async getParentCommit(commitOid: GitVersion): Promise<GitVersion | null> {
		try {
			const oid = await this._impl.getParentCommit(commitOid.toString());
			return GitVersion.from(oid);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	@trace({ level: Level.Internal })
	async countChangedFiles(searchIn: string): Promise<UpstreamCountFileChanges> {
		try {
			return await this._impl.countChangedFiles(searchIn);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	@trace({ level: Level.Internal })
	async restore(staged: boolean, filePaths: Path[]): Promise<void> {
		try {
			return await this._impl.restore(staged, filePaths);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	@trace({ level: Level.Full })
	async diff(opts: DiffConfig): Promise<DiffTree2TreeInfo> {
		try {
			return await this._impl.diff(opts);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	@trace({ level: Level.Full })
	async hasMergeConflictsWithRemoteBranch(branch: GitBranch | string, data: GitSourceData): Promise<string[]> {
		try {
			return await this._impl.hasMergeConflicts(branch.toString(), data);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value }, "merge");
		}
	}

	@trace({ level: Level.Full })
	async getCommitInfo(oid: GitVersion, opts: GetCommitInfoOpts): Promise<GitVersionData[]> {
		try {
			return await this._impl.getCommitInfo(oid.toString(), opts);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	getRemoteName(): Promise<string> {
		const REMOTE = "origin";
		return Promise.resolve(REMOTE);
	}

	readFile(filePath: Path, scope: TreeReadScope): Promise<ArrayBuffer> {
		try {
			return this._impl.readFile(this._truncatePath(filePath), scope);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	readDir(dirPath: Path, scope: TreeReadScope): Promise<DirEntry[]> {
		try {
			return this._impl.readDir(this._truncatePath(dirPath), scope);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	fileStat(filePath: Path, scope: TreeReadScope): Promise<FileStat> {
		try {
			return this._impl.fileStat(this._truncatePath(filePath), scope);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	readDirStats(dirPath: Path, scope: TreeReadScope): Promise<DirStat[]> {
		try {
			return this._impl.readDirStats(this._truncatePath(dirPath), scope);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	fileExists(filePath: Path, scope: TreeReadScope): Promise<boolean> {
		try {
			return this._impl.fileExists(this._truncatePath(filePath), scope);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	getReferencesByGlob(patterns: string[]): Promise<RefInfo[]> {
		try {
			return this._impl.getReferencesByGlob(patterns);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	async gc(opts: GcOptions): Promise<void> {
		try {
			return await this._impl.gc(opts);
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	async lfsPrune(): Promise<void> {
		try {
			return await this._impl.lfsPrune();
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	async healthcheck(): Promise<void> {
		try {
			return await this._impl.healthcheck();
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	async storageStats(): Promise<StorageStats> {
		try {
			return await this._impl.storageStats();
		} catch (e) {
			throw getGitError(e, { repositoryPath: this._repoPath.value });
		}
	}

	async getConfigVal(name: string): Promise<string> {
		return await this._impl.getConfigVal(name);
	}

	async setConfigVal(name: string, val: ConfigValue): Promise<void> {
		return await this._impl.setConfigVal(name, val);
	}

	// A listener must not turn a fetch into a failure or replace the git error the caller inspects.
	private async _emitFetch(result: { force: boolean } & FetchResult): Promise<void> {
		try {
			await this._events.emit("fetch", { commands: this, ...result });
		} catch (e) {
			span()?.recordException(e);
		}
	}

	// A force fetch (`+refs/*:refs/*`) moves the local branches; a regular one moves `refs/remotes/origin/*`.
	private _headRef(name: string | undefined, force: boolean): string | null {
		if (!name) return null;
		return force ? name : `origin/${name}`;
	}

	private async _getOid(ref: string | null): Promise<string | null> {
		if (!ref) return null;
		try {
			return (await this._impl.getCommitHash(ref)).toString();
		} catch {
			return null;
		}
	}

	// Clone records the default branch in a symref; a catalog published from here has none, and a renamed
	// default leaves it dangling.
	private async _getRecordedRemoteHeadRef(force: boolean): Promise<string | null> {
		if (!this._defaultBranchName) {
			const recorded = await this._readRemoteHeadSymref();
			if (recorded && (await this._getOid(`origin/${recorded}`))) this._defaultBranchName = recorded;
		}
		return this._headRef(this._defaultBranchName, force);
	}

	// In the web build the query never returns and keeps the repository's read lock, so every write stalls.
	private _mayAskRemoteForDefaultBranch(): boolean {
		return !this._defaultBranchLookupFailed && getExecutingEnvironment() !== "web";
	}

	// The default branch is learnt from the remote only after a fetch, so every head it may move is noted first.
	private async _snapshotHeads(force: boolean): Promise<Map<string, string>> {
		const heads = new Map<string, string>();
		const refs = await this._impl
			.getReferencesByGlob([force ? "refs/heads/*" : "refs/remotes/origin/*"])
			.catch((): RefInfo[] => []);
		for (const { kind, name } of refs) {
			const ref = kind === "branch" ? this._headRef(name, force) : null;
			const oid = await this._getOid(ref);
			if (oid) heads.set(ref, oid);
		}
		return heads;
	}

	// Asked right after a successful fetch, when the remote is known to answer. No answer (offline, a rejected
	// token) is asked again after the next one; an error is not, it would recur on every fetch.
	private async _askRemoteForHeadRef(data: GitSourceData, force: boolean): Promise<string | null> {
		if (!this._mayAskRemoteForDefaultBranch()) return null;
		try {
			const name = (await this._impl.getDefaultBranch(data))?.toString();
			if (name) this._defaultBranchName = name;
		} catch (e) {
			this._defaultBranchLookupFailed = true;
			addEvent("default-branch-unresolved", Level.Internal, {
				error: e instanceof LibGit2Error ? e.reason : String(e),
			});
		}
		return this._headRef(this._defaultBranchName, force);
	}

	private async _readRemoteHeadSymref(): Promise<string | null> {
		try {
			// A bare catalog's path is mounted with its git tree, which has no `.git`; bare repositories are
			// cloned into `.git` too (crates/git/src/actions/clone.rs).
			const disk = this._fp instanceof MountFileProvider ? this._fp.default() : this._fp;
			const symref = await disk.read(this._repoPath.join(new Path(".git/refs/remotes/origin/HEAD")));
			return /^ref: refs\/remotes\/origin\/(.+)$/m.exec(symref)?.[1] ?? null;
		} catch {
			return null;
		}
	}

	private _truncatePath(path: Path): Path {
		const inRepo = splitScopedFolderPath(this._repoPath, path);
		if (inRepo) return inRepo.relative;
		return path.value[0] === "/" ? new Path(path.value.substring(1)) : path;
	}
}

export default GitCommands;
