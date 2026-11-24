import type { AppConfig } from "@app/config/AppConfig";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { CatalogProps } from "@core/FileStructue/Catalog/CatalogProps";
import type FileStructure from "@core/FileStructue/FileStructure";
import { XxHash } from "@core/Hash/Hasher";
import ConfluenceStorage from "@ext/confluence/core/logic/ConfluenceStorage";
import type ConfluenceStorageData from "@ext/confluence/core/model/ConfluenceStorageData";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import type { RemoteProgress } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import GitStorage from "@ext/git/core/GitStorage/GitStorage";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import type BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import t from "@ext/localization/locale/translate";
import { Level, trace, traced } from "@ext/loggers/opentelemetry";
import NotionStorage from "@ext/notion/logic/NotionStorage";
import type NotionStorageData from "@ext/notion/model/NotionStorageData";
import SharedCloneProgressManager, { type SharedCloneProgress } from "@ext/storage/logic/SharedCloneProgress";
import isGitSourceType from "@ext/storage/logic/SourceDataProvider/logic/isGitSourceType";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import type StorageData from "@ext/storage/models/StorageData";
import type { Workspace } from "@ext/workspace/Workspace";
import assert from "assert";
import type Storage from "./Storage";

export type OnCloneFinish = (path: Path, isCancelled: boolean) => Promise<boolean> | boolean;

export type CloneOptions = {
	out: Path;
	data: StorageData;
	branch: string;
	onFinish: OnCloneFinish;
	isBare?: boolean;
	allowNonEmptyDir?: boolean;
	skipLfsPull?: boolean;
	authServiceUrl?: string;
};

export type GitStorageCloneResult = {
	isCancelledByUser: boolean;
};

type StorageCloneResult = {
	isCancelledByUser: boolean;
} | null;

/** Relative to the workspace root, not the root itself, and never stepping through `.` or `..`. */
const isInsideWorkspace = (path: Path): boolean => {
	const { value } = path;
	if (!value || value.startsWith("/") || /^[a-zA-Z]:/.test(value)) return false;
	return value.split("/").every((segment) => segment && segment !== "." && segment !== "..");
};

export default class StorageProvider {
	private _currentClonePromises = new Set<Promise<unknown>>();
	private _maxConcurrent = 3;

	async getStorageByPath(path: Path, fp: FileProvider, config: AppConfig): Promise<Storage> {
		const isInit = await GitStorage.isInit(fp, path);
		if (!isInit) return null;

		return new GitStorage(path, fp, config?.services.auth.url);
	}

	async initStorage(fp: FileProvider, path: Path, data: StorageData, config: AppConfig) {
		if (isGitSourceType(data.source.sourceType))
			await GitStorage.init(path, fp, data as GitStorageData, config?.services?.auth?.url);
		return await this.getStorageByPath(path, fp, config);
	}

	async clone(fs: FileStructure, opts: CloneOptions): Promise<RemoteProgress> {
		assert(opts, "clone options are required but not provided");
		assert(opts.out, "out path is required for clone");
		assert(isInsideWorkspace(opts.out), `clone target must lie inside the workspace; got "${opts.out.value}"`);

		const sharedProgressId = fs.fp.default().rootPath.join(opts.out).toString();
		const progress = SharedCloneProgressManager.instance.createProgress(sharedProgressId, true);
		let removableOut: Path | null = null;

		try {
			if (!(await hasContent(fs.fp, opts.out))) removableOut = opts.out;
			const result = await this._takeSlot(async () => {
				progress.setStarted();
				return await this._cloneStorageBasedOnType(fs, progress, opts);
			});
			const isCancelled = result?.isCancelledByUser ?? false;
			const isCancelledByCallback = await opts.onFinish?.(opts.out, isCancelled);
			progress.setFinish(isCancelled || isCancelledByCallback);
		} catch (e) {
			await this._cleanupOnError(fs, progress, removableOut, e);
		} finally {
			SharedCloneProgressManager.instance.removeAsInProgress(sharedProgressId);
		}
		return progress.progress;
	}

	async recover(repo: BrokenRepository, data: StorageData, onFinish?: OnCloneFinish) {
		assert(repo, "repo is required");
		assert(data?.source, `data.source is required for recover; got ${JSON.stringify(data)}`);

		const sharedProgressId = repo.absolutePath.toString();
		const progress = SharedCloneProgressManager.instance.createProgress(sharedProgressId, false);

		try {
			const result = await this._takeSlot(async () => {
				progress.setStartedSilent();
				return await repo.recover({
					data: data.source as GitSourceData,
					progress,
				});
			});
			const isCancelled = result?.isCancelledByUser ?? false;
			const isCancelledByCallback = await onFinish?.(repo.absolutePath, isCancelled);
			progress.setFinish(isCancelled || isCancelledByCallback);
		} catch (e) {
			progress.setError(e);
		} finally {
			SharedCloneProgressManager.instance.removeAsInProgress(sharedProgressId);
		}
	}

	async cancelClone(fs: FileStructure, path: Path) {
		assert(path);

		const absolutePath = fs.fp.default().rootPath.join(path);
		const progress = SharedCloneProgressManager.instance.getProgress(absolutePath.toString());
		assert(progress);

		await GitStorage.cancel(progress.cancelToken, fs, path);
	}

	disposeCloneProgress(absolutePath: Path) {
		assert(absolutePath);
		const id = absolutePath.toString();
		SharedCloneProgressManager.instance.disposeProgress(id);
	}

	getCloneProgress(absolutePath: Path): RemoteProgress {
		assert(absolutePath);

		const id = absolutePath.toString();
		const shared = SharedCloneProgressManager.instance.getProgress(id);

		if (!shared) return null;
		return { ...shared.progress, cancellable: shared.cancelToken > 0 };
	}

	onCloneDone(absolutePath: Path, onDone: () => void) {
		const shared = SharedCloneProgressManager.instance.getProgress(absolutePath.toString());
		assert(shared, `no clone is running into ${absolutePath.value}`);
		shared.onDone(onDone);
	}

	tryReviveCloneProgress(workspace: Workspace, path: Path, initProps: CatalogProps, cancelTokens: number[]) {
		assert(initProps);
		assert(path);

		if (initProps.isCloning) return;

		const possibleId = workspace.getFileProvider().default().rootPath.join(path).toString();
		if (!SharedCloneProgressManager.instance.hasSavedAsInProgress(possibleId)) return;

		const id = XxHash.hasher().hash(possibleId).finalize();
		const hasCancelToken = cancelTokens.some((e) => e === id);
		const isWeb = getExecutingEnvironment() === "web";

		if (!hasCancelToken && !isWeb) {
			SharedCloneProgressManager.instance.removeAsInProgress(possibleId);
			return;
		}

		const resetCloningFlags = () => {
			delete initProps.isCloning;
			delete initProps.cloneCancelDisabled;
			delete initProps.redirectOnClone;
		};

		// `traced` records a refused or failed removal; the progress callback has no caller to hand it to.
		const forgetCatalog = (deleteFromFs: boolean) => {
			void traced("clone-revive-remove-catalog", { level: Level.Internal }, () =>
				workspace.removeCatalogByPath(path, deleteFromFs),
			).catch(() => undefined);
		};

		const existingProgress = SharedCloneProgressManager.instance.getProgress(possibleId);
		if (existingProgress) {
			initProps.isCloning = true;
			initProps.cloneCancelDisabled = true;
			existingProgress.onDone((p) => {
				SharedCloneProgressManager.instance.removeAsInProgress(possibleId);
				resetCloningFlags();
				if (p.type === "error") forgetCatalog(true);
				if (p.type === "finish" && p.data.isCancelled) forgetCatalog(false);
			});
			return;
		}

		const progress = SharedCloneProgressManager.instance.createProgress(possibleId, false);

		progress.onDone((p) => {
			SharedCloneProgressManager.instance.removeAsInProgress(possibleId);
			resetCloningFlags();
			if (p.type === "error") forgetCatalog(true);
			if (p.type === "finish" && p.data.isCancelled) forgetCatalog(false);
		});

		if (isWeb) {
			initProps.isCloning = true;
			initProps.cloneCancelDisabled = true;
			progress.startEventWaitTimer(3000);
			return;
		}

		if (hasCancelToken) {
			initProps.isCloning = true;
			progress.disableTimer();
			progress.withCancelToken(id);
			progress[id] = progress.setProgress.bind(progress);
		}
	}

	// Clones saved as in-progress for this workspace, as paths relative to its root. A clone that is still
	// waiting for a free slot has no directory on disk yet, so this list is the only trace it leaves.
	getSavedClonePaths(fs: FileStructure): Path[] {
		const root = `${fs.fp.default().rootPath.toString()}/`;
		return SharedCloneProgressManager.instance
			.getAllSavedAsInProgress()
			.filter((e) => e.startsWith(root))
			.map((e) => new Path(e.slice(root.length)));
	}

	cleanupProgressCache(fs: FileStructure, entries: Path[]) {
		const root = `${fs.fp.default().rootPath.toString()}/`;
		const all = SharedCloneProgressManager.instance.getAllSavedAsInProgress().filter((e) => e.startsWith(root));
		const ids = entries.map((e) => fs.fp.default().rootPath.join(e).toString());
		for (const saved of all) {
			if (!ids.some((e) => e === saved)) SharedCloneProgressManager.instance.removeAsInProgress(saved);
		}
	}

	private async _cloneStorageBasedOnType(
		fs: FileStructure,
		progress: SharedCloneProgress,
		opts: CloneOptions,
	): Promise<StorageCloneResult> {
		const { data } = opts;
		const sourceType = data.source?.sourceType;
		assert(sourceType, "source.sourceType is required");

		if (isGitSourceType(sourceType)) return await this._cloneGitStorage(fs, progress, opts);

		progress.setStartedSilent();

		if (sourceType === SourceType.confluenceCloud || sourceType === SourceType.confluenceServer)
			return await this._cloneConfluenceStorage(fs, opts);
		if (sourceType === SourceType.notion) return await this._cloneNotionStorage(fs, opts);
	}

	private async _cloneGitStorage(
		fs: FileStructure,
		progress: SharedCloneProgress,
		opts: CloneOptions,
	): Promise<GitStorageCloneResult> {
		const { data, out, branch, isBare, skipLfsPull } = opts;

		const absoluteOut = fs.fp.default().rootPath.join(out);

		const cancelToken = XxHash.hasher().hash(absoluteOut).finalize();
		let isCancelledByUser = false;

		progress.withCancelToken(cancelToken);
		progress.disableTimer();

		try {
			await GitStorage.clone({
				fs,
				branch,
				allowNonEmptyDir: opts.allowNonEmptyDir,
				repositoryPath: out,
				data: data as GitStorageData,
				source: data.source as GitSourceData,
				cancelToken,
				isBare,
				skipLfsPull,
				onProgress: progress.setProgress.bind(progress),
			});
		} catch (e) {
			const isCancelled =
				e.props?.errorCode === GitErrorCode.CancelledOperation ||
				e.cause?.props?.errorCode === GitErrorCode.CancelledOperation;

			if (isCancelled) {
				isCancelledByUser = true;
				return { isCancelledByUser };
			}

			throw e;
		}

		return { isCancelledByUser };
	}

	private async _cloneConfluenceStorage(fs: FileStructure, opts: CloneOptions) {
		const { data, out, authServiceUrl } = opts;

		await ConfluenceStorage.clone({
			fs,
			data: data as ConfluenceStorageData,
			catalogPath: out,
			authServiceUrl,
		});

		return null;
	}

	private async _cloneNotionStorage(fs: FileStructure, opts: CloneOptions) {
		const { data, out } = opts;

		await NotionStorage.clone({
			fs,
			data: data as NotionStorageData,
			catalogPath: out,
		});

		return null;
	}

	/** `removablePath` is `null` when the clone went into a folder that already had files: they are not its own. */
	private async _cleanupOnError(
		fs: FileStructure,
		progress: SharedCloneProgress,
		removablePath: Path | null,
		e: Error | DefaultError,
	) {
		if (removablePath) await this._removeFailedClone(fs, removablePath).catch(() => null);

		if (e instanceof DefaultError) {
			progress.setError(e);
			return;
		}

		const message = t("git.clone.error.generic");
		const title = t("git.clone.error.cannot-clone");
		progress.setError(new DefaultError(message, e, { showCause: true }, null, title));
	}

	// A folder left behind is recorded by this span and must not keep the progress from ending: everyone
	// waiting on it (the UI, re-read workspaces) would wait for the life of the process.
	@trace({ level: Level.Internal })
	private async _removeFailedClone(fs: FileStructure, path: Path) {
		if (await fs.fp.exists(path)) await fs.fp.delete(path);
	}

	// Waiting and taking the slot have to happen in one method: with a separate wait step every caller
	// checks the limit before the first of them has registered anything, and the limit never applies.
	private async _takeSlot<T>(action: () => Promise<T>): Promise<T> {
		// A slot frees up as soon as any clone settles. A failing clone frees its slot just like a
		// successful one — without the catch its rejection would spread to everyone waiting here.
		while (this._currentClonePromises.size >= this._maxConcurrent)
			await Promise.race(this._currentClonePromises).catch(() => null);

		// Nothing may await between the check above and the registration below.
		const promise = action();
		this._currentClonePromises.add(promise);

		try {
			return await promise;
		} finally {
			this._currentClonePromises.delete(promise);
		}
	}
}

const hasContent = async (fp: FileProvider, path: Path): Promise<boolean> =>
	(await fp.exists(path)) && (await fp.readdir(path)).length > 0;
