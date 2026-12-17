import type { AppConfig } from "@app/config/AppConfig";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import type { RunningOperation } from "@app/resolveModule/rustcall/running";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type CatalogEntry from "@core/FileStructue/Catalog/CatalogEntry";
import type FileStructure from "@core/FileStructue/FileStructure";
import { XxHash } from "@core/Hash/Hasher";
import {
	isSettled,
	OperationCancelled,
	type OperationHandle,
	type OperationSettledListener,
	type OperationState,
} from "@core/Operations/Operation";
import type OperationMirror from "@core/Operations/OperationMirror";
import type OperationRegistry from "@core/Operations/OperationRegistry";
import ConfluenceStorage from "@ext/confluence/core/logic/ConfluenceStorage";
import type ConfluenceStorageData from "@ext/confluence/core/model/ConfluenceStorageData";
import { copyStaticSite } from "@ext/enterprise-cloud/logic/StaticSiteCopy/copyStaticSite";
import type { StaticSiteCopyStorageData } from "@ext/enterprise-cloud/types/StaticSiteCopy";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import { getGitErrorCode } from "@ext/git/core/GitCommands/errors/logic/getGitErrorText";
import isCancelledOperation from "@ext/git/core/GitCommands/errors/logic/isCancelledOperation";
import isNetworkFailure from "@ext/git/core/GitCommands/errors/logic/isNetworkFailure";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import type { RemoteProgress } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import GitStorage, { type RunningClone } from "@ext/git/core/GitStorage/GitStorage";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import type BrokenRepository from "@ext/git/core/Repository/BrokenRepository";
import t from "@ext/localization/locale/translate";
import { Level, span, traced } from "@ext/loggers/opentelemetry";
import NotionStorage from "@ext/notion/logic/NotionStorage";
import type NotionStorageData from "@ext/notion/model/NotionStorageData";
import cloneSubject from "@ext/storage/logic/cloneSubject";
import isGitSourceType from "@ext/storage/logic/SourceDataProvider/logic/isGitSourceType";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import savedClones from "@ext/storage/logic/savedClones";
import type StorageData from "@ext/storage/models/StorageData";
import type { Workspace } from "@ext/workspace/Workspace";
import assert from "assert";
import type Storage from "./Storage";

export type OnCloneFinish = (path: Path, isCancelled: boolean) => Promise<boolean> | boolean;

export type CloneOptions = {
	out: Path;
	/** `cloneSubject` of the catalog the folder holds; the folder may be named otherwise. */
	subject: string;
	data: StorageData;
	branch: string;
	onFinish?: OnCloneFinish;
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

/** How a clone or a recovery ended, for a caller that waits for it. */
export type CloneOutcome = { status: "done" | "cancelled" } | { status: "error"; error: Error };

export type CloneKind = RunningClone["kind"];

type CloneOperation = OperationHandle<RemoteProgress>;

export const CLONE_KINDS: CloneKind[] = ["clone", "recover"];

/** How a clone the network dropped is retried: `retries` times after the first attempt, `delayMs` before each. */
export type CloneRetry = { retries: number; delayMs: number };

const CLONE_RETRY: CloneRetry = { retries: 3, delayMs: 3000 };

const REMOTE_SILENCE_CHECK_MS = 3000;
const REMOTE_SILENCE_LIMIT_MS = 6000;
const NO_PROGRESS: RemoteProgress = { type: "download-no-progress", data: {} };
const WAITING_SERVER: RemoteProgress = { type: "waiting-server", data: {} };

const remoteSilence = {
	ms: REMOTE_SILENCE_CHECK_MS,
	error: () =>
		new DefaultError(`Clone progress event waiting timed out (${REMOTE_SILENCE_LIMIT_MS}ms)`, null, {
			errorCode: GitErrorCode.CloneError,
		}),
};

/**
 * From here the operation can be cancelled: `cancel` stops the git call that works for it. The returned function
 * detaches `cancel` once that call has ended, so a cancel later on does not reach a call that is gone.
 */
const cancelThrough = (operation: CloneOperation, cancel: () => Promise<unknown>): (() => void) => {
	operation.setCancellable(true);
	const onAbort = () => {
		// `traced` records a failed cancel; the request that asked for it has been answered already.
		void traced("clone-cancel", { level: Level.Internal }, cancel).catch(() => undefined);
	};
	operation.signal.addEventListener("abort", onAbort);
	return () => operation.signal.removeEventListener("abort", onAbort);
};

/** `true` once `ms` have passed, `false` as soon as the signal aborts. */
const waitUnlessAborted = (ms: number, signal: AbortSignal): Promise<boolean> =>
	new Promise((resolve) => {
		if (signal.aborted) return resolve(false);
		const onAbort = () => {
			clearTimeout(timer);
			resolve(false);
		};
		const timer = setTimeout(() => {
			signal.removeEventListener("abort", onAbort);
			resolve(true);
		}, ms);
		signal.addEventListener("abort", onAbort, { once: true });
	});

/** Once the user cancelled, whatever the git call then fails with is that cancel, and ends the way a cancel does. */
const cancelledIfAborted =
	(operation: CloneOperation) =>
	(e: Error): GitStorageCloneResult => {
		if (!operation.signal.aborted) throw e;
		return { isCancelledByUser: true };
	};

/** Relative to the workspace root, not the root itself, and never stepping through `.` or `..`. */
const isInsideWorkspace = (path: Path): boolean => {
	const { value } = path;
	if (!value || value.startsWith("/") || /^[a-zA-Z]:/.test(value)) return false;
	return value.split("/").every((segment) => segment && segment !== "." && segment !== "..");
};

export default class StorageProvider {
	private _currentClonePromises = new Set<Promise<unknown>>();
	private _maxConcurrent = 3;
	private _goingAt = new Map<string, Pick<OperationState, "kind" | "subject">>();

	constructor(
		private readonly _operations: OperationRegistry,
		private readonly _mirror: OperationMirror | null,
		private readonly _retry: CloneRetry = CLONE_RETRY,
	) {}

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

	clone(fs: FileStructure, opts: CloneOptions): Promise<CloneOutcome> {
		assert(opts, "clone options are required but not provided");
		assert(opts.out, "out path is required for clone");
		assert(isInsideWorkspace(opts.out), `clone target must lie inside the workspace; got "${opts.out.value}"`);

		const savedId = fs.fp.default().rootPath.join(opts.out).toString();

		return this._start("clone", opts.subject, savedId, async (operation) => {
			savedClones.add(savedId);
			let removableOut: Path | null = null;

			try {
				if (!(await hasContent(fs.fp, opts.out))) removableOut = opts.out;
				const result = await this._takeSlot(() => {
					operation.setStatus("running");
					return this._cloneRetryingNetwork(fs, operation, opts, removableOut);
				});
				const isCancelled = result?.isCancelledByUser ?? false;
				const isCancelledByCallback = await opts.onFinish?.(opts.out, isCancelled);
				return isCancelled || isCancelledByCallback;
			} catch (e) {
				throw await this._cleanupOnError(fs, removableOut, e);
			} finally {
				savedClones.remove(savedId);
			}
		});
	}

	recover(repo: BrokenRepository, subject: string, data: StorageData, onFinish?: OnCloneFinish) {
		assert(repo, "repo is required");
		assert(data?.source, `data.source is required for recover; got ${JSON.stringify(data)}`);

		return this._start("recover", subject, repo.absolutePath.toString(), async (operation) => {
			const result = await this._takeSlot(() => {
				operation.setStatus("running");
				operation.report(NO_PROGRESS);
				const recovering = repo.recover({
					data: data.source as GitSourceData,
					onProgress: operation.report,
					onCancellable: (cancel) => cancelThrough(operation, cancel),
				});
				return recovering.catch(cancelledIfAborted(operation));
			});
			const isCancelled = result?.isCancelledByUser ?? false;
			const isCancelledByCallback = await onFinish?.(repo.absolutePath, isCancelled);
			return isCancelled || isCancelledByCallback;
		});
	}

	/** The clone or the recovery of the catalog that is going, in this window or in another. */
	findGoing(subject: string): OperationState | null {
		const found = CLONE_KINDS.map((kind) => this._operations.find(kind, subject));
		return found.find((operation) => operation && !isSettled(operation.status)) ?? null;
	}

	/** By the folder, not by the catalog: the catalog in a folder may get another name while the folder is cloned into. */
	findGoingAt(folder: Path): OperationState | null {
		const taken = this._goingAt.get(folder.toString());
		const operation = taken ? this._operations.find(taken.kind, taken.subject) : null;
		return operation && !isSettled(operation.status) ? operation : null;
	}

	onSettled(operation: OperationState, listener: OperationSettledListener): void {
		this._operations.onSettled(operation.kind, operation.subject, listener);
	}

	/** A catalog keeps one outcome, of its clone or of its recovery: the card shows whichever ended last. */
	forgetSettled(subject: string): void {
		for (const kind of CLONE_KINDS) {
			const operation = this._operations.find(kind, subject);
			if (operation) this._operations.forget(operation.id);
		}
	}

	/**
	 * Marks the entry as cloning when its clone outlived the page that started it: in the desktop backend it is
	 * followed from `running`, in another tab of the browser through the mirror.
	 */
	reviveClone(workspace: Workspace, entry: CatalogEntry, running: RunningOperation[]): void {
		const { basePath: path, props } = entry;
		if (props.isCloning) return;

		const fs = workspace.getFileStructure();
		const savedId = fs.fp.default().rootPath.join(path).toString();
		const subject = cloneSubject(workspace.path(), entry.name);
		const going = this.findGoing(subject);
		const call = GitStorage.runningCloneAt(fs.fp.default(), path, running);
		const isOrphan = !!call && !going;
		if (!savedClones.has(savedId) && !isOrphan) return;

		const remote = getExecutingEnvironment() === "web" ? this._mirror : null;
		if (!call && !remote) {
			savedClones.remove(savedId);
			return;
		}

		props.isCloning = true;
		if (going || remote) props.cloneCancelDisabled = true;
		const kind = going?.kind ?? (remote ? "clone" : call.kind);
		const cleanup =
			kind === "clone"
				? (status: "error" | "cancelled") =>
						traced("clone-revive-remove-catalog", { level: Level.Internal }, () =>
							workspace.removeCatalogByPath(path, status === "error"),
						)
				: undefined;
		if (!going && remote) {
			remote.follow({ kind: "clone", subject, keepOutcome: true }, remoteSilence, cleanup);
			this._occupy(savedId, "clone", subject);
		}
		if (!going && !remote) this._followRunning(fs, path, call, subject, cleanup);

		this._operations.onSettled(kind, subject, ({ status }) => {
			savedClones.remove(savedId);
			delete props.isCloning;
			delete props.cloneCancelDisabled;
			delete props.redirectOnClone;
			// The owner cleans up failed clones itself; cancellation only drops the revived entry, keeping its files.
			if (going && cleanup && status === "cancelled") void cleanup(status).catch(() => undefined);
		});
	}

	// Clones saved as in-progress for this workspace, as paths relative to its root. A clone that is still
	// waiting for a free slot has no directory on disk yet, so this list is the only trace it leaves.
	getSavedClonePaths(fs: FileStructure): Path[] {
		const root = `${fs.fp.default().rootPath.toString()}/`;
		return savedClones
			.all()
			.filter((e) => e.startsWith(root))
			.map((e) => new Path(e.slice(root.length)));
	}

	cleanupProgressCache(fs: FileStructure, entries: Path[]) {
		const root = `${fs.fp.default().rootPath.toString()}/`;
		const all = savedClones.all().filter((e) => e.startsWith(root));
		const ids = entries.map((e) => fs.fp.default().rootPath.join(e).toString());
		for (const saved of all) {
			if (!ids.some((e) => e === saved)) savedClones.remove(saved);
		}
	}

	/** `work` answers whether the clone was cancelled; the outcome stays for a card that starts to watch late. */
	private _start(
		kind: CloneKind,
		subject: string,
		folder: string,
		work: (operation: CloneOperation) => Promise<boolean>,
	): Promise<CloneOutcome> {
		this.forgetSettled(subject);
		let failure: Error;
		this._operations.start<RemoteProgress>({ kind, subject, keepOutcome: true }, async (operation) => {
			operation.setStatus("queued");
			const isCancelled = await work(operation).catch((e) => {
				failure = e;
				throw e;
			});
			if (isCancelled) throw new OperationCancelled();
		});
		this._occupy(folder, kind, subject);

		return new Promise((resolve) => {
			this._operations.onSettled(kind, subject, ({ status }) => {
				if (status === "error") resolve({ status, error: failure });
				else resolve({ status: status === "done" ? "done" : "cancelled" });
			});
		});
	}

	private _occupy(folder: string, kind: CloneKind, subject: string): void {
		this._goingAt.set(folder, { kind, subject });
		this._operations.onSettled(kind, subject, () => {
			if (this._goingAt.get(folder)?.subject === subject) this._goingAt.delete(folder);
		});
	}

	private _followRunning(
		fs: FileStructure,
		path: Path,
		call: RunningClone,
		subject: string,
		onFailure?: (status: "error" | "cancelled") => Promise<void>,
	): void {
		const folder = fs.fp.default().rootPath.join(path).toString();
		void this._start(call.kind, subject, folder, async (operation) => {
			operation.setStatus("running");
			cancelThrough(operation, () => GitStorage.cancel(call.id, fs, path));
			try {
				await GitStorage.followRunningClone(fs.fp.default(), path, call, operation.report);
				return false;
			} catch (e) {
				const cancelled = operation.signal.aborted || isCancelledOperation(e);
				operation.setCancellable(false);
				await onFailure?.(cancelled ? "cancelled" : "error");
				if (cancelled) return true;
				throw e;
			}
		});
	}

	/** The slot stays taken through the pause: the clones queued behind it would reach for the same network. */
	private _cloneRetryingNetwork(
		fs: FileStructure,
		operation: CloneOperation,
		opts: CloneOptions,
		removableOut: Path | null,
	): Promise<StorageCloneResult> {
		const { retries, delayMs } = this._retry;
		return traced(
			"clone",
			{ level: Level.Important, args: [{ out: opts.out.value, retries, delayMs }] },
			async () => {
				// Taken before the first await: the browser's context manager does not follow native async/await.
				const cloneSpan = span();
				for (let retriesLeft = retries; ; retriesLeft--) {
					const retry = retries - retriesLeft + 1;
					try {
						return await this._cloneStorageBasedOnType(fs, operation, opts);
					} catch (e) {
						if (!isNetworkFailure(e)) throw e;
						const errorCode = getGitErrorCode(e);
						if (!retriesLeft) {
							cloneSpan?.addEvent("retries-ran-out", { retries, errorCode });
							throw e;
						}
						cloneSpan?.addEvent("retry", { retry, retries, delayMs, errorCode });
						operation.report(WAITING_SERVER);
						await this._removeLeftover(fs, removableOut);
						if (!(await waitUnlessAborted(delayMs, operation.signal))) {
							cloneSpan?.addEvent("retry-cancelled", { retry });
							return { isCancelledByUser: true };
						}
					}
				}
			},
		);
	}

	private async _cloneStorageBasedOnType(
		fs: FileStructure,
		operation: CloneOperation,
		opts: CloneOptions,
	): Promise<StorageCloneResult> {
		const { data } = opts;
		const sourceType = data.source?.sourceType;
		assert(sourceType, "source.sourceType is required");

		if (isGitSourceType(sourceType)) return await this._cloneGitStorage(fs, operation, opts);

		operation.report(NO_PROGRESS);

		if (sourceType === SourceType.confluenceCloud || sourceType === SourceType.confluenceServer)
			return await this._cloneConfluenceStorage(fs, opts);
		if (sourceType === SourceType.notion) return await this._cloneNotionStorage(fs, opts);
		if (sourceType === SourceType.gesCloudSite) return await this._copyStaticSite(fs, operation, opts);
	}

	private async _cloneGitStorage(
		fs: FileStructure,
		operation: CloneOperation,
		opts: CloneOptions,
	): Promise<GitStorageCloneResult> {
		const { data, out, branch, isBare, skipLfsPull } = opts;

		const absoluteOut = fs.fp.default().rootPath.join(out);
		const cancelToken = XxHash.hasher().hash(absoluteOut).finalize();
		const detachCancel = cancelThrough(operation, () => GitStorage.cancel(cancelToken, fs, out));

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
				onProgress: operation.report,
			});
		} catch (e) {
			// `CancelledOperation` is guessed from the libgit2 message, and a clone that loses the network dies with the
			// same words: only a cancel asked for through the operation makes the failure a cancel.
			return cancelledIfAborted(operation)(e);
		} finally {
			detachCancel();
		}

		return { isCancelledByUser: false };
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

	private async _copyStaticSite(
		fs: FileStructure,
		operation: CloneOperation,
		opts: CloneOptions,
	): Promise<StorageCloneResult> {
		try {
			await copyStaticSite({
				fs,
				data: opts.data as StaticSiteCopyStorageData,
				catalogPath: opts.out,
				signal: operation.signal,
			});
		} catch (e) {
			return cancelledIfAborted(operation)(e);
		}
		return { isCancelledByUser: false };
	}

	/** What the clone fails with. `removablePath` is `null` when the folder had files before: they are not the clone's. */
	private async _cleanupOnError(fs: FileStructure, removablePath: Path | null, e: Error): Promise<DefaultError> {
		await this._removeLeftover(fs, removablePath);
		if (e instanceof DefaultError) return e;

		const message = t("git.clone.error.generic");
		const title = t("git.clone.error.cannot-clone");
		return new DefaultError(message, e, { showCause: true }, null, title);
	}

	/** What a failed attempt made. `removablePath` is `null` when the folder had files before: they are not the clone's. */
	private async _removeLeftover(fs: FileStructure, removablePath: Path | null): Promise<void> {
		if (!removablePath) return;
		// A folder left behind is recorded by this span and must not keep the clone from ending: everyone
		// waiting on it (the card, re-read workspaces) would wait for the life of the process.
		await traced("clone-remove-failed", { level: Level.Internal }, async () => {
			if (await fs.fp.exists(removablePath)) await fs.fp.delete(removablePath);
		}).catch(() => null);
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
