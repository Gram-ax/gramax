import type ApplicationCache from "@app/cache/ApplicationCache";
import type { AppConfig } from "@app/config/AppConfig";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import type { RunningOperation } from "@app/resolveModule/rustcall/running";
import type Context from "@core/Context/Context";
import { createEventEmitter, type Event } from "@core/Event/EventEmitter";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import type Path from "@core/FileProvider/Path/Path";
import type BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import type CatalogEntry from "@core/FileStructue/Catalog/CatalogEntry";
import type FileStructure from "@core/FileStructue/FileStructure";
import type { OperationSettledListener, OperationState } from "@core/Operations/Operation";
import type OperationMirror from "@core/Operations/OperationMirror";
import type OperationRegistry from "@core/Operations/OperationRegistry";
import parseStorageUrl from "@core/utils/parseStorageUrl";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import GitTreeReadError from "@ext/git/core/GitCommands/errors/GitTreeReadError";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import { resetRepo, setBare } from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";
import type GitStorage from "@ext/git/core/GitStorage/GitStorage";
import getUrlFromGitStorageData from "@ext/git/core/GitStorage/utils/getUrlFromGitStorageData";
import GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import BareRepository from "@ext/git/core/Repository/BareRepository";
import BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import NullRepository from "@ext/git/core/Repository/NullRepository";
import type Repository from "@ext/git/core/Repository/Repository";
import WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import { Level, trace } from "@ext/loggers/opentelemetry";
import type UserInfo from "@ext/security/logic/User/UserInfo";
import cloneSubject from "@ext/storage/logic/cloneSubject";
import isGitSourceType from "@ext/storage/logic/SourceDataProvider/logic/isGitSourceType";
import type { ProxiedSourceDataCtx } from "@ext/storage/logic/SourceDataProvider/logic/SourceDataCtx";
import type { SourceDataProvider } from "@ext/storage/logic/SourceDataProvider/logic/SourceDataProvider";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";
import type Storage from "@ext/storage/logic/Storage";
import StorageProvider, { type CloneOutcome, type OnCloneFinish } from "@ext/storage/logic/StorageProvider";
import type StorageData from "@ext/storage/models/StorageData";
import type { Workspace } from "@ext/workspace/Workspace";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";
import assert from "assert";
import type { Catalog } from "../../../../logic/FileStructue/Catalog/Catalog";

export type RepositoryProviderEvents = Event<"connect-repository", { repo: Repository }> &
	Event<"before-connect-repository", { catalog: Catalog }>;

export default class RepositoryProvider {
	private _sdp: SourceDataProvider;
	private _sp: StorageProvider;
	private _events = createEventEmitter<RepositoryProviderEvents>();

	constructor(
		private _config: AppConfig,
		operations: OperationRegistry,
		private _cache: ApplicationCache,
		mirror: OperationMirror | null = null,
	) {
		this._sp = new StorageProvider(operations, mirror);
	}

	@trace({ level: Level.Important, name: "RepositoryProvider.resetRepo" })
	static async resetRepo() {
		return await resetRepo();
	}

	get events() {
		return this._events;
	}

	get cache() {
		return this._cache;
	}

	addSourceDataProvider(sdp: SourceDataProvider) {
		this._sdp = sdp;
	}

	getSourceDatas(ctx: Context, workspaceId?: WorkspacePath): SourceData[] {
		return this._sdp.withContext(ctx).getSourceDatas(workspaceId);
	}

	@trace({ level: Level.Important })
	removeSource(ctx: Context, storageName: string) {
		this._sdp.withContext(ctx).removeSource(storageName);
	}

	getSourceData<T extends SourceData = SourceData>(
		ctx: Context,
		storageName: string,
		workspaceId?: WorkspacePath,
	): ProxiedSourceDataCtx<T> {
		const sdp = this._sdp.withContext(ctx);
		const isExist = sdp.isSourceExists(storageName, workspaceId);
		if (!isExist) return null;
		return sdp.getSourceByName(storageName, workspaceId) as ProxiedSourceDataCtx<T>;
	}

	getSourceUserInfo(ctx: Context, storageName: string): UserInfo {
		const data = this.getSourceData(ctx, storageName);
		if (!data) return null;
		return { mail: data.userEmail, name: data.userName, id: data.userEmail };
	}

	@trace({ level: Level.Important, omitArgs: true })
	setSourceData(ctx: Context, data: SourceData, workspaceId?: WorkspacePath): string {
		return this._sdp.withContext(ctx).updateSource(data, workspaceId);
	}

	@trace({ level: Level.Important })
	async getRepositoryByPath(path: Path, fp: FileProvider, error?: Error): Promise<Repository> {
		const gvc = new GitVersionControl(path, fp);
		let storage: Storage;
		let readError = error;

		try {
			if (getExecutingEnvironment() === "docportal") {
				const readOnly = !!this._config?.isReadOnly;
				const readable = await setBare({ repoPath: fp.rootPath.join(path).value, bare: readOnly });
				if (readOnly && !readable) readError ??= new GitTreeReadError(path.value);
			}
			storage = await this._sp.getStorageByPath(path, fp, this._config);

			if (readError) {
				return new BrokenRepository(path, fp, gvc, storage, this._cache).withError(readError);
			}
			return await this._makeRepository(path, fp, gvc, storage);
		} catch (error) {
			return new BrokenRepository(path, fp, gvc, storage, this._cache).withError(error);
		}
	}

	static null() {
		return NullRepository.instance;
	}

	@trace({ level: Level.Important })
	async update(repo: Repository, fp: FileProvider, newPath: Path): Promise<void> {
		const gvc = new GitVersionControl(newPath, fp);
		const storage = await this._sp.getStorageByPath(newPath, fp, this._config);
		repo.update(newPath, gvc, storage, fp);
	}

	@trace({ level: Level.Important, omitArgs: true })
	async initNew(catalog: Catalog, fp: FileProvider, data: StorageData): Promise<Repository> {
		await this._events.emit("before-connect-repository", { catalog });
		const gvc = await GitVersionControl.init(fp, catalog.basePath, data.source);
		const storage = await this._sp.initStorage(fp, catalog.basePath, data, this._config);
		const repo = await this._makeRepository(catalog.basePath, fp, gvc, storage);
		await this._events.emit("connect-repository", { repo });
		return repo;
	}

	getSavedClonePaths(fs: FileStructure): Path[] {
		return this._sp.getSavedClonePaths(fs);
	}

	cleanupProgressCache(fs: FileStructure, entries: Path[]) {
		this._sp.cleanupProgressCache(fs, entries);
	}

	async validateEqualCatalogNames(ctx: Context, path: Path, data: StorageData, storage: Storage): Promise<void> {
		if (!storage) return;

		const isGit = isGitSourceType(await storage.getType()) && isGitSourceType(data.source.sourceType);
		if (!isGit) return;

		const cloneData = data as GitStorageData;

		const sourceData = this.getSourceData(ctx, await storage.getSourceName());
		const repData = (await storage.getStorageData(sourceData)) as GitStorageData;

		const isEqual = cloneData.source.domain === repData.source?.domain && cloneData.group === repData.group;

		if (isEqual) return;
		throw new GitError(GitErrorCode.AlreadyExistsError, null, { repositoryPath: path.value }, "clone");
	}

	async isSameRepository(data: StorageData, storage: Storage): Promise<boolean> {
		if (!storage || !isGitSourceType(data.source?.sourceType)) return false;
		const requested = parseStorageUrl(getUrlFromGitStorageData(data as GitStorageData));
		const same = (a: string, b: string) => (a ?? "").toLowerCase() === (b ?? "").toLowerCase();
		return (
			same(requested.domain, await storage.getSourceName()) &&
			same(requested.group, await (storage as GitStorage).getGroup()) &&
			same(requested.name, await (storage as GitStorage).getName())
		);
	}

	reviveClone(workspace: Workspace, entry: CatalogEntry, running: RunningOperation[]) {
		this._sp.reviveClone(workspace, entry, running);
	}

	/**
	 * Throws at the call when nothing can start, as for a catalog whose clone is going. The promise of a clone that
	 * started tells how it ended and never rejects.
	 */
	@trace({ level: Level.Important, omitArgs: true })
	clone(
		fs: FileStructure,
		path: Path,
		subject: string,
		data: StorageData,
		isBare = false,
		branch?: string,
		skipLfsPull?: boolean,
		onCloneFinish?: OnCloneFinish,
		authServiceUrl?: string,
	): Promise<CloneOutcome> {
		return this._sp.clone(fs, {
			out: path,
			subject,
			data,
			isBare,
			branch,
			skipLfsPull,
			onFinish: onCloneFinish,
			authServiceUrl,
		});
	}

	/** Throws and answers the way {@link clone} does. */
	@trace({ level: Level.Important, omitArgs: true })
	recover(
		repo: BrokenRepository,
		subject: string,
		data: StorageData,
		onFinish?: OnCloneFinish,
	): Promise<CloneOutcome> {
		assert(data, "StorageData is required");
		assert(
			isGitSourceType(data?.source?.sourceType),
			`data.source.sourceType must be SourceType.git; got ${data.source.sourceType}`,
		);

		return this._sp.recover(repo, subject, data, onFinish);
	}

	/** The clone or the recovery of the catalog that is going, in this window or in another. */
	findGoingClone(subject: string): OperationState | null {
		return this._sp.findGoing(subject);
	}

	findGoingCloneAt(folder: Path): OperationState | null {
		return this._sp.findGoingAt(folder);
	}

	onCloneSettled(clone: OperationState, listener: OperationSettledListener): void {
		this._sp.onSettled(clone, listener);
	}

	tryInitEntryCloningStatus(workspacePath: WorkspacePath, catalog: BaseCatalog, onCloneDone: () => void) {
		const subject = cloneSubject(workspacePath, catalog.name);
		const going = this._sp.findGoing(subject);
		if (!going) return this._sp.forgetSettled(subject);

		catalog.props.isCloning = true;
		this._sp.onSettled(going, onCloneDone);
	}

	private async _makeRepository(
		path: Path,
		fp: FileProvider,
		gvc: GitVersionControl,
		storage: Storage,
	): Promise<Repository> {
		if (await gvc?.isBare()) return new BareRepository(path, fp, gvc, storage, this._cache);
		return new WorkdirRepository(path, fp, gvc, storage, this._cache, this._config?.isReadOnly);
	}
}
