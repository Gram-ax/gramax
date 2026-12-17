import type { RunningOperation } from "@app/resolveModule/rustcall/running";
import { getHttpsRepositoryUrl } from "@components/libs/utils";
import { createEventEmitter, type UnsubscribeToken } from "@core/Event/EventEmitter";
import type FileStructure from "@core/FileStructue/FileStructure";
import type DefaultError from "@ext/errorHandlers/logic/DefaultError";
import gitMergeConverter from "@ext/git/actions/MergeConflictHandler/logic/GitMergeConverter";
import type GitMergeResult from "@ext/git/actions/MergeConflictHandler/model/GitMergeResult";
import type GitSourceApi from "@ext/git/actions/Source/GitSourceApi";
import { makeSourceApi } from "@ext/git/actions/Source/makeSourceApi";
import type { CancelToken, RemoteProgress } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import getUrlFromGitStorageData from "@ext/git/core/GitStorage/utils/getUrlFromGitStorageData";
import { Level, logError, trace } from "@ext/loggers/opentelemetry";
import SourceDataCtx, { type ProxiedSourceDataCtx } from "@ext/storage/logic/SourceDataProvider/logic/SourceDataCtx";
import assert from "assert";
import type FileProvider from "../../../../logic/FileProvider/model/FileProvider";
import type Path from "../../../../logic/FileProvider/Path/Path";
import parseStorageUrl, { type StorageUrl } from "../../../../logic/utils/parseStorageUrl";
import SourceType from "../../../storage/logic/SourceDataProvider/model/SourceType";
import type Storage from "../../../storage/logic/Storage";
import type { PushOptions, StorageEvents } from "../../../storage/logic/Storage";
import getPartGitSourceDataByStorageName from "../../../storage/logic/utils/getPartSourceDataByStorageName";
import getStorageNameByData from "../../../storage/logic/utils/getStorageNameByData";
import type Branch from "../../../VersionControl/model/branch/Branch";
import GitError from "../GitCommands/errors/GitError";
import isCancelledOperation from "../GitCommands/errors/logic/isCancelledOperation";
import GitErrorCode from "../GitCommands/errors/model/GitErrorCode";
import GitCommands from "../GitCommands/GitCommands";
import { createCancelToken } from "../GitCommands/LibGit2IntermediateCommands";
import gitDataParser, { type GitDataParser } from "../GitDataParser/GitDataParser";
import type GitShareData from "../model/GitShareData";
import type GitSourceData from "../model/GitSourceData.schema";
import type GitStorageData from "../model/GitStorageData";
import type GitStorageUrl from "../model/GitStorageUrl";
import type GitCloneData from "./GitCloneData";

const cancelledPush = (repositoryPath: Path, error?: unknown) =>
	new GitError(
		GitErrorCode.CancelledOperation,
		error instanceof Error ? error : null,
		{ repositoryPath: repositoryPath.value },
		"push",
	);

export type RunningClone = RunningOperation & { kind: "clone" | "recover" };

export default class GitStorage implements Storage {
	private _url: GitStorageUrl;
	private _gitRepository: GitCommands;
	private _syncCount: { pull: number; push: number; changed: number; hasChanges: boolean };
	private _syncSearchInPath = "";
	private _parsedUrl: StorageUrl;
	private _cachedDefaultBranch: Branch;
	private static _gitDataParser: GitDataParser = gitDataParser;
	private _events = createEventEmitter<StorageEvents>();
	// Held, not read: the emitter drops a listener whose token has been garbage-collected.
	private _fetchForwardToken: UnsubscribeToken;

	constructor(
		private _path: Path,
		private _fp: FileProvider,
		private _authServiceUrl?: string,
	) {
		this._gitRepository = new GitCommands(this._fp, this._path);
		this._fetchForwardToken = this._gitRepository.events.on("fetch", ({ force, error, code, remoteHeadChanged }) =>
			this._events.emit("fetch", { storage: this, force, error, code, remoteHeadChanged }),
		);
	}

	@trace({ level: Level.Full })
	static async isInit(fp: FileProvider, path: Path): Promise<boolean> {
		const git = new GitCommands(fp, path);
		return (await git.isInit()) && (await git.hasRemote());
	}

	static async cancel(cancelToken: CancelToken, fs: FileStructure, repoPath: Path) {
		const gitRepository = new GitCommands(fs.fp.default(), repoPath);
		await gitRepository.cancel(cancelToken);
	}

	static listRunning(fp: FileProvider, path: Path): Promise<RunningOperation[]> {
		return new GitCommands(fp, path).listRunning();
	}

	/** The push among `running` that belongs to the repository at `path`. */
	static runningPushAt(fp: FileProvider, path: Path, running: RunningOperation[]): RunningOperation | undefined {
		const git = new GitCommands(fp, path);
		return running.find((operation) => operation.kind === "push" && git.isRunningHere(operation));
	}

	static followRunningPush(
		fp: FileProvider,
		path: Path,
		push: RunningOperation,
		onProgress: (progress: RemoteProgress) => void,
	): Promise<boolean> {
		return new GitCommands(fp, path).followRunningPush(push, onProgress);
	}

	/** The clone or the recovery among `running` that works in the folder at `path`. */
	static runningCloneAt(fp: FileProvider, path: Path, running: RunningOperation[]): RunningClone | undefined {
		const isClone = (operation: RunningOperation): operation is RunningClone => operation.kind !== "push";
		const clones = running.filter(isClone);
		if (!clones.length) return undefined;
		const git = new GitCommands(fp, path);
		return clones.find((operation) => git.isRunningHere(operation));
	}

	static followRunningClone(
		fp: FileProvider,
		path: Path,
		clone: RunningClone,
		onProgress: (progress: RemoteProgress) => void,
	): Promise<boolean> {
		return new GitCommands(fp, path).followRunningClone(clone, onProgress);
	}

	@trace({ level: Level.Internal })
	static async clone({
		fs,
		data,
		source,
		branch,
		cancelToken,
		allowNonEmptyDir = false,
		isBare = false,
		onProgress,
		repositoryPath,
		skipLfsPull = false,
	}: GitCloneData) {
		const gitRepository = new GitCommands(fs.fp.default(), repositoryPath);
		const currentUrl = getUrlFromGitStorageData(data);
		try {
			await gitRepository.clone(getHttpsRepositoryUrl(currentUrl), source, cancelToken, {
				branch,
				isBare,
				onProgress,
				allowNonEmptyDir,
				skipLfsPull,
			});
		} catch (e) {
			if (((e as GitError).cause as DefaultError)?.props?.errorCode === GitErrorCode.CancelledOperation) throw e;

			await (source as ProxiedSourceDataCtx<GitSourceData>).assertValid?.(e);
			throw e;
		}
	}

	@trace({ level: Level.Internal })
	static async init(repositoryPath: Path, fp: FileProvider, data: GitStorageData, authServiceUrl?: string) {
		// A plain Git source has no provider API: there is nothing to look up or create, and the push
		// below tells whether the repository is there.
		const sourceApi = makeSourceApi(data.source, authServiceUrl) as GitSourceApi | undefined;
		await sourceApi?.assertStorageExist(data);

		if (
			data.source.sourceType === SourceType.gitHub ||
			data.source.sourceType === SourceType.gitVerse ||
			data.source.sourceType === SourceType.gitea
		) {
			await sourceApi.createRepository(data);
		}

		const gitRepository = new GitCommands(fp, repositoryPath);
		try {
			await gitRepository.addRemote(data);
		} catch (e) {
			const sourceCtx = SourceDataCtx.init(data.source, authServiceUrl, () => {}, null);
			await sourceCtx.assertValid(e as Error);
			throw e;
		}
	}

	get events() {
		return this._events;
	}

	getPath(): Path {
		return this._path;
	}

	setSyncSearchInPath(path: string) {
		this._syncSearchInPath = path;
	}

	async getName(): Promise<string> {
		const parsedUrl = await this._getParsedUrl();
		return parsedUrl.name;
	}

	async getGroup() {
		const parsedUrl = await this._getParsedUrl();
		return parsedUrl.group;
	}

	@trace({ level: Level.Full })
	async getDefaultBranch(source: GitSourceData): Promise<Branch | null> {
		if (!this._cachedDefaultBranch) this._cachedDefaultBranch = await this._gitRepository.getDefaultBranch(source);
		return this._cachedDefaultBranch;
	}

	async getSourceName() {
		const parsedUrl = await this._getParsedUrl();
		return parsedUrl.domain;
	}
	async getType() {
		return getPartGitSourceDataByStorageName(await this.getSourceName()).sourceType;
	}

	async getStorageData(source: GitSourceData): Promise<GitStorageData> {
		return {
			group: await this.getGroup(),
			name: await this.getName(),
			source,
		};
	}

	@trace({ level: Level.Full })
	async getShareData(source: GitSourceData, branch: string, filePath: Path): Promise<GitShareData> {
		return {
			name: await this.getName(),
			group: await this.getGroup(),
			branch,
			domain: source.domain,
			protocol: source.protocol,
			sourceType: source.sourceType,
			filePath: filePath.value.split("/").filter(Boolean),
			isPublic: false,
		};
	}

	async getUrl(): Promise<GitStorageUrl> {
		if (!this._url) await this._initRepositoryUrl();
		return this._url;
	}

	async push(source: GitSourceData, { onProgress, signal }: PushOptions = {}) {
		await this.validateStorageName(source);
		if (signal?.aborted) throw cancelledPush(this._path, signal.reason);

		const cancelToken = signal ? createCancelToken() : undefined;
		const cancel = () => {
			if (cancelToken) void this._gitRepository.cancel(cancelToken).catch(() => undefined);
		};
		signal?.addEventListener("abort", cancel, { once: true });

		try {
			await this._gitRepository.push(source, cancelToken, onProgress);
		} catch (e) {
			if (isCancelledOperation(e as GitError)) throw e;
			if (signal?.aborted) throw cancelledPush(this._path, e);
			await (source as ProxiedSourceDataCtx<GitSourceData>).assertValid?.(e);
			throw e;
		} finally {
			signal?.removeEventListener("abort", cancel);
		}

		await this.updateSyncCount();
	}

	async getSyncCount() {
		if (!this._syncCount) await this.updateSyncCount();
		return this._syncCount;
	}

	async updateSyncCount() {
		this._syncCount = await this._gitRepository.countChangedFiles(this._syncSearchInPath);
	}

	getRemoteName(): Promise<string> {
		return this._gitRepository.getRemoteName();
	}

	async pull(source: GitSourceData): Promise<GitMergeResult[]> {
		let conflicts: GitMergeResult[] = [];
		const remoteName = (await this._gitRepository.getCurrentBranch()).getData().remoteName;
		if (remoteName) {
			try {
				conflicts = gitMergeConverter(await this._gitRepository.pull(source));
			} catch (e) {
				await (source as ProxiedSourceDataCtx<GitSourceData>)?.assertValid?.(e);
				throw e;
			}
		}
		if (!conflicts.length) await this.update();
		return conflicts;
	}

	async getFileLink(path: Path, branch?: Branch): Promise<string> {
		return GitStorage._gitDataParser.getEditFileLink(
			await this.getSourceName(),
			await this.getGroup(),
			await this.getName(),
			branch ? await this._gitRepository.getRemoteBranchName(branch.toString()) : "master",
			path,
			await this.getType(),
		);
	}

	async getStorageByPath(path: Path): Promise<{ storage: GitStorage; relativePath: Path }> {
		return { storage: this, relativePath: path };
	}

	@trace({ level: Level.Internal })
	async fetch(source: GitSourceData, force = false, lock = true) {
		try {
			await this._gitRepository.fetch(source, force, lock);
		} catch (e) {
			await (source as ProxiedSourceDataCtx<GitSourceData>).assertValid?.(e);
			throw e;
		}
		await this.updateSyncCount();
	}

	@trace({ level: Level.Full })
	async update() {
		await this._initRepositoryUrl();
		await this.updateSyncCount();
	}

	deleteRemoteBranch(branch: string, data: GitSourceData): Promise<void> {
		return this._gitRepository.deleteBranch(branch, true, data);
	}

	async validateStorageName(source: GitSourceData) {
		const storageName = getStorageNameByData(source);
		assert(
			storageName === (await this.getSourceName()),
			`storage name mismatch: ${storageName} !== ${await this.getSourceName()}; can't push to this storage`,
		);
	}

	private async _getParsedUrl() {
		if (!this._parsedUrl) this._parsedUrl = parseStorageUrl(await this.getUrl());
		return this._parsedUrl;
	}

	private async _initRepositoryUrl() {
		try {
			const hasRemote = await this._gitRepository.hasRemote();
			if (!hasRemote) return;
			this._url = await this._gitRepository.getRemoteUrl();
		} catch (error) {
			logError("git-remote-url-failed", error);
		}
	}
}
