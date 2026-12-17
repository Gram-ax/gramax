import type ApplicationCache from "@app/cache/ApplicationCache";
import { getExecutingEnvironment } from "@app/resolveModule/env";
import type { UnsubscribeToken } from "@core/Event/EventEmitter";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import MountFileProvider from "@core/FileProvider/MountFileProvider/MountFileProvider";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import type Path from "@core/FileProvider/Path/Path";
import GitAttributes from "@core/GitLfs/logic/GitAttributes";
import asyncUtils from "@core/utils/asyncUtils";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type GitMergeResult from "@ext/git/actions/MergeConflictHandler/model/GitMergeResult";
import type { GitMergeResultContent } from "@ext/git/actions/MergeConflictHandler/model/GitMergeResultContent";
import MergeConflictCaller from "@ext/git/actions/MergeConflictHandler/model/MergeConflictCaller";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import type { StashInfo } from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";
import type { DiffTree2TreeFile } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import collectIncomingMoves from "@ext/git/core/GitConflict/logic/collectIncomingMoves";
import hasOpenConflicts from "@ext/git/core/GitConflict/logic/hasOpenConflicts";
import { isDeletionOpen, isFileConflict } from "@ext/git/core/GitConflict/logic/isOpenConflict";
import { openDisputes } from "@ext/git/core/GitConflict/logic/mergeProperties";
import partitionStagedPaths, { type StagingPartition } from "@ext/git/core/GitConflict/logic/partitionStagedPaths";
import replayStash from "@ext/git/core/GitMergeConflictResolver/Stash/replayStash";
import type GitStorage from "@ext/git/core/GitStorage/GitStorage";
import type GitVersionControl from "@ext/git/core/GitVersionControl/GitVersionControl";
import type { GitStatus } from "@ext/git/core/GitWatcher/model/GitStatus";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import GitStash from "@ext/git/core/model/GitStash";
import type { GitVersion } from "@ext/git/core/model/GitVersion";
import Repository, {
	type CheckoutOptions,
	type ConflictReport,
	type IsShouldSyncOptions,
	type MergeOptions,
	type PublishOptions,
	type SyncOptions,
	type SyncResult,
} from "@ext/git/core/Repository/Repository";
import RepositoryStateProvider, {
	type RepositoryCheckoutState,
	type RepositoryMergeConflictState,
	type RepositoryStashConflictState,
	type RepositorySyncingState,
} from "@ext/git/core/Repository/state/RepositoryState";
import { withRepositoryLock } from "@ext/git/core/Repository/withRepositoryLock";
import t from "@ext/localization/locale/translate";
import { Level, logError, span, trace } from "@ext/loggers/opentelemetry";
import isGitSourceType from "@ext/storage/logic/SourceDataProvider/logic/isGitSourceType";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";
import type Storage from "@ext/storage/logic/Storage";
import type { PushOptions } from "@ext/storage/logic/Storage";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

type PullResult = {
	mergeFiles: GitMergeResultContent[];
	mergeConflict: boolean;
};

export default class WorkdirRepository extends Repository {
	private _stateRestored = false;
	private _state: RepositoryStateProvider;
	private _unsubscribeTokens: UnsubscribeToken[] = [];
	private _stagingPaused = false;
	private _stagingBuffer: Path[] = [];

	/**
	 * Everything staged so far, as one chain.
	 *
	 * The file provider's events are fired and not awaited, so a write reaches the index some time
	 * after it reaches the disk. Anything that reads the index as the list of changes — the stash
	 * above all — has to be able to wait for that, or it decides there is nothing to put aside while
	 * the edit is still on its way.
	 */
	private _staging: Promise<void> = Promise.resolve();

	constructor(
		repoPath: Path,
		fp: FileProvider,
		gvc: GitVersionControl,
		storage: Storage,
		cache: ApplicationCache,
		readOnly?: boolean,
	) {
		super(repoPath, fp, gvc, storage, cache, readOnly);
		this._state = new RepositoryStateProvider(this, this._repoPath, this._fp);
	}

	@trace({ level: Level.Full })
	subscribeFpEvents() {
		if (this._unsubscribeTokens.length > 0) return;
		if (!(this._fp instanceof MountFileProvider && this._fp.default() instanceof DiskFileProvider)) return;
		if (!this._gvc || this._unsubscribeTokens.length) return;

		this._unsubscribeTokens.push(
			DiskFileProvider.events.on("write", (e) => this._gitIndexAddFiles([e.path])),
			DiskFileProvider.events.on("move", (e) => this._gitIndexAddFiles([e.from, e.to])),
			DiskFileProvider.events.on("copy", (e) => this._gitIndexAddFiles([e.from, e.to])),
			DiskFileProvider.events.on("delete", (e) => this._gitIndexAddFiles([e.path])),
		);
	}

	unsubscribeEvents() {
		this._unsubscribeTokens.forEach((token) => DiskFileProvider.events.off(token));
		this._unsubscribeTokens = [];
	}

	pauseGitStaging() {
		this._stagingPaused = true;
		this._stagingBuffer = [];
	}

	async resumeGitStaging() {
		this._stagingPaused = false;
		const paths = this._stagingBuffer;
		if (paths.length > 0) await this._gitIndexAddFiles(paths);
		this._stagingBuffer = [];
	}

	private _deletedStatusAttrs(statuses: GitStatus[], filesToPublish?: Path[]) {
		const selected = filesToPublish?.length ? new Set(filesToPublish.map((path) => path.value)) : null;
		const deleted = statuses.filter(
			(status) => status.status === FileStatus.delete && (!selected || selected.has(status.path.value)),
		);

		return {
			"deleted.count": deleted.length,
			"deleted.paths": deleted.slice(0, 100).map((status) => status.path.value),
			"deleted.truncated": deleted.length > 100,
		};
	}

	private async _addDeletedStatusEvent(name: string, filesToPublish?: Path[]) {
		const activeSpan = span();
		if (!activeSpan) return;

		try {
			const statuses = await this.gvc.getChanges("index");
			activeSpan.addEvent(name, this._deletedStatusAttrs(statuses, filesToPublish));
		} catch (e) {
			activeSpan.addEvent(`${name}-failed`, { error: String(e) });
		}
	}

	checkoutIfCurrentBranchNotExist(): Promise<{ hasCheckout: boolean }> {
		return Promise.resolve({ hasCheckout: false });
	}

	async publish(data: PublishOptions): Promise<void> {
		const { data: sourceData, onPush, onProgress, onlyPush, restoreIfFail, signal } = data;
		await this._events.emit("before-publish", { repo: this, sourceData });

		if (onlyPush !== true) {
			const { commitMessage, onAdd, onCommit } = data;
			const settled = this.takeSettledByConflicts();
			const filesToPublish = data.filesToPublish && [...data.filesToPublish, ...settled];
			onAdd?.();
			await this._addDeletedStatusEvent("git-status-before-publish-commit", filesToPublish);
			await this.gvc.commit(commitMessage, sourceData, null, filesToPublish);
			await this.conflictManifest?.forgetMoves(filesToPublish?.map((path) => path.value));
			onCommit?.();
		}

		await this.storage.updateSyncCount();
		await this._push({ data: sourceData, onPush, onProgress, restoreIfFail, signal });
		await this._events.emit("publish", { repo: this });
		this.gvc.update();
	}

	async canSync(): Promise<boolean> {
		const toPush = (await this.storage.getSyncCount()).push;
		if (toPush > 0) return false;
		const status = await this.gvc.getChanges("index");
		return !status.length;
	}

	@trace({ level: Level.Full })
	async isShouldSync({ data, shouldFetch, onFetch }: IsShouldSyncOptions): Promise<boolean> {
		const toPull = (await this.storage.getSyncCount()).pull;
		if (toPull > 0) return true;

		if (shouldFetch) {
			await this.storage.fetch(data, false, false);
			onFetch?.();
		}

		const syncCount = await this.storage.getSyncCount();
		return syncCount.pull > 0;
	}

	@trace({ level: Level.Full })
	async status(cached = true): Promise<GitStatus[]> {
		if (cached) return this.gvc.getCachedStatus("workdir") ?? (await this.gvc.getChanges("workdir"));
		return await this.gvc.getChanges("workdir");
	}

	@trace({ level: Level.Internal })
	sync(options: SyncOptions): Promise<SyncResult> {
		return this._oneAtATime(() => this._sync(options));
	}

	private async _sync({ data, onPull, onPush }: SyncOptions): Promise<SyncResult> {
		await this._events.emit("before-git-change", { repo: this, sourceData: data });
		let toPush = (await this.storage.getSyncCount()).push;
		if (toPush > 0) {
			// TODO:
			// handle commit merge too
		}

		const changedBeforePull = new Set((await this.status(false)).map(({ path }) => path.value));
		const beforePullVersion = await this.gvc.getCurrentVersion();
		const { mergeFiles, mergeConflict } = await this._pull({ data, onPull, caller: MergeConflictCaller.Sync });

		this.gvc.update();
		const afterPullVersion = await this.gvc.getCurrentVersion();
		await this._reportIncomingMoves(changedBeforePull, beforePullVersion, afterPullVersion);

		toPush = (await this.storage.getSyncCount()).push;

		if (toPush > 0 && !mergeConflict) {
			await this._push({ data, onPush });
			this.gvc.update();
		}

		const afterPushVersion = await this.gvc.getCurrentVersion();
		const isVersionChanged = !beforePullVersion.compare(afterPushVersion);

		const paths = mergeFiles.map(({ path }) => path);
		const mutable = { mergeData: mergeFiles };
		if (mutable.mergeData.length > 0) {
			await this._events.emit("conflicts-detected", { mutable, repo: this, sourceData: data });
		}
		await this._events.emit("sync", { repo: this, isVersionChanged });

		await this.gvc.checkChanges(beforePullVersion, afterPullVersion);

		return {
			conflicts: { files: mutable.mergeData, paths },
			isVersionChanged,
			before: beforePullVersion,
			after: afterPushVersion,
		};
	}

	@trace({ level: Level.Internal })
	checkout(options: CheckoutOptions): Promise<ConflictReport> {
		return this._oneAtATime(() => this._checkout(options));
	}

	private async _checkout({
		data,
		branch,
		onCheckout,
		onPull,
		force,
		restoring,
		transferChanges = true,
	}: CheckoutOptions): Promise<ConflictReport> {
		if (!restoring) await this._events.emit("before-git-change", { repo: this, sourceData: data });
		if (!restoring) await this._refuseWhileConflicted();
		if (!transferChanges && (await this.status(false)).length > 0) {
			throw new DefaultError(
				t("git.checkout.error.local-changes-present"),
				undefined,
				undefined,
				true,
				t("git.checkout.error.conflict"),
			);
		}
		const oldVersion = await this.gvc.getCurrentVersion();
		const oldBranch = await this.gvc.getCurrentBranch();
		const allBranches = (await this.gvc.getAllBranches()).map((b) => b.getData().remoteName ?? b.getData().name);

		// After the stash, not before: a stash that throws leaves the state file saying `checkout`, and
		// the record of what the repository was doing before is then the thing that was lost.
		const stashOid = await this.stash();
		const state: RepositoryCheckoutState = { value: "checkout", data: { to: branch } };
		await this._state.saveState(state);

		let mergeFiles: GitMergeResultContent[] = [];

		try {
			if (!allBranches.includes(branch) && !data.isInvalid) await this.storage.fetch(data);
			await this.gvc.checkoutToBranch(data as GitSourceData, branch, force);
			onCheckout?.(branch);

			const isWeb = getExecutingEnvironment() === "web";
			if (!isWeb) await this.gvc.add();
			const changes = await this.gvc.getChanges("index");

			if (!data.isInvalid && !changes.length && !stashOid) {
				try {
					mergeFiles = (await this._pull({ data, onPull, stashOid, caller: MergeConflictCaller.Branch }))
						.mergeFiles;
				} catch (e) {
					await this.gvc.checkoutToBranch(data as GitSourceData, oldBranch.toString());
					await this._state.resetState();
					throw e;
				}
			} else if (stashOid) {
				// `oldVersion` is the head of the branch we just left, and aborting the conflict resets the
				// branch the repository is standing on to it. After a checkout that is a different branch, so
				// the name it belongs to has to travel with it — see `GitStashConflictResolver.abortMerge`.
				mergeFiles = await this._applyStashWithConflicts(stashOid, oldVersion, oldBranch.toString());
			}
		} catch (e) {
			// Between the stash and the apply the working copy is empty and the change is a commit in
			// `refs/stash` and nowhere else. Whatever went wrong here, that has to go back before the error
			// reaches the caller — otherwise the user is looking at a catalog their work has vanished from.
			await this._putBackAfterFailedCheckout(stashOid);
			throw e;
		}
		const paths = mergeFiles.map(({ path }) => path);
		if (mergeFiles.length > 0) {
			const mutable = { mergeData: mergeFiles };
			await this._events.emit("conflicts-detected", { mutable, repo: this, sourceData: data });
			mergeFiles = mutable.mergeData;
		}

		this.gvc.update();
		const newVersion = await this.gvc.getCurrentVersion();

		await this._events.emit("checkout", { repo: this, branch });
		await this.gvc.checkChanges(oldVersion, newVersion);

		const innerState = this._state.inner.value;
		if (innerState !== "stashConflict" && innerState !== "mergeConflict") await this._state.resetState();
		return { files: mergeFiles, paths };
	}

	async validateMerge(): Promise<void> {
		if ((await this.gvc.getChanges("workdir")).length > 0)
			// Expected: the dialog asks to publish or discard the changes, so it carries no technical details.
			throw new GitError(GitErrorCode.WorkingDirNotEmpty, null, {
				repositoryPath: this.gvc.getPath().value,
				showCause: false,
			});
	}

	@trace({ level: Level.Internal })
	async merge({
		data,
		targetBranch,
		deleteAfterMerge,
		squash,
		validateMerge = true,
		isMergeRequest,
		mergeTargetOnConflict,
	}: MergeOptions): Promise<GitMergeResultContent[]> {
		if (validateMerge) await this.validateMerge();

		const branchNameBefore = (await this.gvc.getCurrentBranch()).toString();
		const shouldMergeTargetOnConflict = Boolean(mergeTargetOnConflict && branchNameBefore !== targetBranch);
		if (shouldMergeTargetOnConflict) {
			const targetRef = await this._fetchTargetRef(targetBranch, data);
			const conflicts = await this.gvc.hasMergeConflictsWithRemoteBranch(targetRef, data as GitSourceData);
			if (conflicts.length) return await this._mergeIntoCurrent(targetRef, data);
		}

		const beforeMergeCommit = await this.gvc.getHeadCommit(targetBranch);
		await this.checkout({ data, branch: targetBranch });

		const mergeResult = await this.gvc.mergeBranch(data as GitSourceData, {
			theirs: branchNameBefore,
			squash,
			isMergeRequest,
		});

		if (!mergeResult.length) {
			if (!data.isInvalid) await this.publish({ data, onlyPush: true, restoreIfFail: false });
			if (deleteAfterMerge) await this.deleteBranch(branchNameBefore, data);
			await this._events.emit("merge", { targetBranch, sourceData: data, beforeMergeCommit });
			return [];
		}

		if (shouldMergeTargetOnConflict) {
			await this.gvc.reset({ mode: "hard" });
			await this.checkout({ data, branch: branchNameBefore, restoring: true });
			const targetRef = await this._fetchTargetRef(targetBranch, data);
			return await this._mergeIntoCurrent(targetRef, data);
		}

		const state: RepositoryMergeConflictState = {
			value: "mergeConflict",
			data: {
				branchNameBefore,
				theirs: branchNameBefore,
				conflictFiles: mergeResult,
				deleteAfterMerge,
				reverseMerge: true,
				squash,
				isMergeRequest,
			},
		};
		await this._state.saveState(state);

		const mutable = { mergeData: await this._state.mergeConflictResolver.convertToMergeResultContent(mergeResult) };
		await this._events.emit("conflicts-detected", { mutable, repo: this, sourceData: data });
		return mutable.mergeData;
	}

	private async _fetchTargetRef(targetBranch: string, data: SourceData): Promise<string> {
		if (data.isInvalid || !this.storage) return targetBranch;
		await this.storage.fetch(data);
		const remoteName = await this.storage.getRemoteName();
		return remoteName ? `${remoteName}/${targetBranch}` : targetBranch;
	}

	private async _mergeIntoCurrent(theirs: string, data: SourceData): Promise<GitMergeResultContent[]> {
		const commitHeadBefore = await this.gvc.getCurrentVersion();
		const mergeResult = await this.gvc.mergeBranch(data as GitSourceData, {
			theirs,
			squash: false,
			isMergeRequest: false,
		});

		if (!mergeResult.length) {
			if (!data.isInvalid) await this.publish({ data, onlyPush: true, restoreIfFail: false });
			return [];
		}

		const state: RepositoryMergeConflictState = {
			value: "mergeConflict",
			data: {
				theirs,
				commitHeadBefore: commitHeadBefore.toString(),
				conflictFiles: mergeResult,
				deleteAfterMerge: false,
				reverseMerge: false,
				squash: false,
				isMergeRequest: false,
			},
		};
		await this._state.saveState(state);

		const mutable = { mergeData: await this._state.mergeConflictResolver.convertToMergeResultContent(mergeResult) };
		await this._events.emit("conflicts-detected", { mutable, repo: this, sourceData: data });
		return mutable.mergeData;
	}

	async getState(): Promise<RepositoryStateProvider> {
		if (this._stateRestored) return this._state;
		await withRepositoryLock(this.absolutePath.value, () => this._restoreState());
		return this._state;
	}

	private async _restoreState(): Promise<void> {
		if (this._stateRestored) return;
		const { value } = await this._state.getState();

		// A conflict is a conversation already open with the user, and the stash it holds belongs to it.
		if (value !== "mergeConflict" && value !== "stashConflict") {
			// Holding the path lock rules out a live sync/checkout, including one in another window.
			if (value === "syncing") await this._undoPartialPull(await this.gvc.getHeadCommit());
			if (value === "checkout" || value === "syncing") await this._state.resetState();
			await this._replayStashesLeftBehind();
		}

		this._stateRestored = true;
	}

	@trace({ level: Level.Internal })
	async deleteBranch(branchName: string, data: SourceData) {
		const branch = await this.gvc.getBranch(branchName);
		const branchRemoteName = branch.getData().remoteName;
		const isGit = isGitSourceType(await this.storage.getType());

		if (branchRemoteName && isGit)
			await (this.storage as GitStorage).deleteRemoteBranch(branchRemoteName, data as GitSourceData);

		await this.gvc.deleteLocalBranch(branchName);
	}

	/**
	 * The stash a failed checkout is holding, put back where the user can see it.
	 *
	 * Against the index rather than `HEAD`, because the checkout may have got as far as switching the
	 * branch: `HEAD` is then a different commit and the working copy is what the index says. A
	 * conflict is left standing as one — the interface it goes to is the same one a sync conflict
	 * uses. If even that fails the stash stays in `refs/stash`, and opening the catalog again replays
	 * it; the error on its way out is the user's answer for now.
	 */
	private async _putBackAfterFailedCheckout(stashOid: GitStash | null): Promise<void> {
		if (!stashOid) {
			await this._state.resetState();
			return;
		}

		try {
			const branchNameBefore = (await this.gvc.getCurrentBranch()).toString();
			const commitHeadBefore = await this.gvc.getCurrentVersion();
			const conflicts = await this.gvc.applyStash(stashOid, { deleteAfterApply: false, againstIndex: true });

			if (conflicts.length) {
				await this._applyStashConflictState(stashOid, conflicts, commitHeadBefore, branchNameBefore);
				return;
			}

			await this.gvc.deleteStash(stashOid);
			await this._state.resetState();
		} catch (error) {
			span()?.addEvent("stash-put-back-failed", { stash: stashOid.toString(), error: String(error) });
			await this._state.resetState();
		}
	}

	/**
	 * Puts back what an interrupted operation stashed and never got to apply.
	 *
	 * Runs when a catalog is opened, and reads `refs/stash` rather than the state file. Between taking
	 * a stash and writing down that it took one, an operation can die — and a checkout never wrote it
	 * down at all. The stash commit is on disk the moment the working copy is emptied, so it is the
	 * only record that is always there. `gc` does not collect it: a ref points at it.
	 *
	 * Replayed against the index, not `HEAD`: by now the user may have been editing, and those edits
	 * are in the index. A conflict is handed to the same interface a sync conflict goes to, but only on
	 * an open with nothing of the user's to put aside: raised over their work, it would keep that work
	 * in `refs/stash` for as long as the conflict stays open. Until then the replay is backed out.
	 *
	 * What the user has written since goes aside first, into a stash of its own. Everything then lands
	 * on a working copy that matches `HEAD`, and a conflict can be abandoned the way every other stash
	 * conflict is — `reset --hard` and replay — without that reset taking their work with it.
	 *
	 * Nothing is deleted before all of it has landed: a stash whose content is on disk only because a
	 * later one has not been settled yet is still the only copy of it.
	 *
	 * Stashes a person made themselves, with `git stash` in a terminal, are theirs to replay.
	 */
	private async _replayStashesLeftBehind(): Promise<void> {
		const pending = await this._stashesLeftBehind();
		if (!pending.length) return;

		span()?.addEvent("stash-left-behind", { count: pending.length });

		const branchNameBefore = (await this.gvc.getCurrentBranch()).toString();
		const commitHeadBefore = await this.gvc.getCurrentVersion();

		// Oldest first, so what was put aside later lands on top of what was put aside earlier; the
		// user's own work, put aside just now, is the last of them and lands on top of everything.
		const replaying = [...pending].reverse().map(({ oid }) => new GitStash(oid));

		let ownWork: GitStash | null = null;

		try {
			ownWork = await this.stash();
			if (ownWork) replaying.push(ownWork);
		} catch (error) {
			// Nothing has been touched yet, so there is nothing to undo — and putting stashes back over
			// work that could not be set aside is exactly what this is here to avoid.
			span()?.addEvent("stash-own-work-failed", { error: String(error) });
			return;
		}

		for (const [index, stash] of replaying.entries()) {
			try {
				const conflicts = await this.gvc.applyStash(stash, { deleteAfterApply: false, againstIndex: true });

				if (conflicts.length) {
					if (ownWork && stash !== ownWork) {
						span()?.addEvent("stash-replay-postponed", { stash: stash.toString() });
						await this.gvc.reset({ mode: "hard", head: commitHeadBefore });
						await this._putOwnWorkBack(ownWork);
						return;
					}

					await this._applyStashConflictState(
						stash,
						conflicts,
						commitHeadBefore,
						branchNameBefore,
						replaying.slice(0, index),
					);
					return;
				}
			} catch (error) {
				// Opening a catalog cannot be the thing that fails, and no stash has been deleted, so the
				// next open tries again. But the working copy was emptied to put the user's own work aside,
				// and leaving it that way is the disappearance this whole method exists to prevent: they
				// would open the catalog and find their text gone, with the only copy in a reflog no
				// interface shows.
				span()?.addEvent("stash-replay-failed", { stash: stash.toString(), error: String(error) });
				await this._putOwnWorkBack(ownWork);
				return;
			}
		}

		for (const stash of replaying) await this.gvc.deleteStash(stash);
		this._state.stashRestored = true;
	}

	/**
	 * Returns the user's own work to the working copy after a replay that could not go on.
	 *
	 * It was put aside a moment ago so that the replay would land on a clean copy; if the replay is
	 * not happening, there is no reason for it to be aside. Failing here leaves it in `refs/stash`
	 * with everything else, which is where the next open looks.
	 */
	private async _putOwnWorkBack(ownWork: GitStash | null): Promise<void> {
		if (!ownWork) return;

		try {
			const conflicts = await this.gvc.applyStash(ownWork, { deleteAfterApply: false, againstIndex: true });

			if (conflicts.length) {
				// An earlier stash landed before the one that failed, so the working copy is no longer what
				// this was taken from and the two disagree. That is a conflict, and it goes where every
				// other stash conflict goes — leaving it unsaid would show the user a catalog holding
				// somebody else's text and none of their own.
				await this._applyStashConflictState(
					ownWork,
					conflicts,
					await this.gvc.getCurrentVersion(),
					(await this.gvc.getCurrentBranch()).toString(),
				);
				return;
			}

			await this.gvc.deleteStash(ownWork);
		} catch (error) {
			span()?.addEvent("stash-own-work-not-returned", { error: String(error), stash: ownWork.toString() });
		}
	}

	/**
	 * The stashes Gramax left behind here, or nothing at all when the question cannot be asked.
	 *
	 * Opening a catalog reaches this before anything has established that the folder is a repository
	 * this process can read, and a folder that is not one has no stash to put back either way.
	 */
	private async _stashesLeftBehind(): Promise<StashInfo[]> {
		try {
			// A stash an unfinished conflict operation is holding is not left behind: it is the way back
			// from that operation, and replaying it here would put the catalog into the conflict the
			// reader is in the middle of resolving.
			const held = new Set(
				Object.values((await this.conflictManifest?.openConflictRecords())?.operations ?? {}).flatMap(
					(operation) => operation.stashOids,
				),
			);
			return (await this.gvc.listStashes()).filter((stash) => !stash.isForeign && !held.has(stash.oid));
		} catch (error) {
			span()?.addEvent("stash-list-failed", { error: String(error) });
			return [];
		}
	}

	private async _applyStashConflictState(
		stashOid: GitStash,
		conflicts: GitMergeResult[],
		commitHeadBefore: GitVersion,
		branchNameBefore: string,
		landed: GitStash[] = [],
	): Promise<void> {
		const state: RepositoryStashConflictState = {
			value: "stashConflict",
			data: {
				branchNameBefore,
				commitHeadBefore: commitHeadBefore.toString(),
				conflictFiles: conflicts,
				reverseMerge: true,
				stashHash: stashOid.toString(),
				...(landed.length && { landedStashes: landed.map((stash) => stash.toString()) }),
			},
		};

		await this._state.saveState(state);
	}

	/** Waits for every write seen so far to have reached the index. */
	async flushGitStaging({ resume = true }: { resume?: boolean } = {}): Promise<void> {
		if (resume && this._stagingPaused) await this.resumeGitStaging();
		await this._staging;
	}

	async attributes(rootPath: Path = this._repoPath): Promise<GitAttributes> {
		return await GitAttributes.parse(this._fp, rootPath, async (attributesPath) => {
			const relative = this._repoPath.subDirectory(attributesPath);
			await this._gvc.add([relative ?? attributesPath]);
		});
	}

	private _gitIndexAddFiles(p: Path[]): Promise<void> {
		// Chained rather than awaited by the caller: the events cannot be awaited, but they can be kept
		// in order, and `flushGitStaging` waits for the tail. The tail swallows the failure so one bad
		// path cannot stop everything staged after it; the caller still gets it.
		const staged = this._staging.then(() => this._stagePaths(p));
		this._staging = staged.catch(() => undefined);
		return staged;
	}

	private async _stagePaths(p: Path[]) {
		const paths = p.filter((x) => {
			if (!x?.value?.length || x.value === this._repoPath.value) return false;
			const relative = this._repoPath.subDirectory(x)?.value;
			return relative && relative !== ".git" && !relative.startsWith(".git/");
		});

		if (paths.length === 0) return;

		span()?.addEvent("git-index-add-files", {
			"paths.count": paths.length,
			paths: paths.slice(0, 100).map((path) => path.value),
			truncated: paths.length > 100,
		});

		if (this._stagingPaused) {
			this._stagingBuffer.push(...paths);
			return;
		}

		const { stage, hold, resolved } = await this._partitionByOpenConflicts(paths);
		if (hold.length) span()?.addEvent("hold", { paths: hold.map((path) => path.value) });
		if (stage.length === 0) return;

		const gitPaths = stage.map((x) => this._repoPath.subDirectory(x));

		try {
			await this.gvc.add(gitPaths);
		} catch (e) {
			logError("git-add-failed", e);
		}
		// Not awaited: this write emits a file event that comes back into this very chain.
		if (resolved.length)
			void this.conflictManifest
				?.apply({ resolved })
				.catch((error) => span()?.addEvent("staged-resolved-apply-failed", { error: String(error) }));
	}

	private async _partitionByOpenConflicts(paths: Path[]): Promise<StagingPartition> {
		const records = (await this.conflictManifest?.openConflictRecords())?.files;
		if (!records || Object.keys(records).length === 0) return { hold: [], resolved: [], stage: paths };

		const candidates = paths
			.map((path) => ({ path, repoPath: this._repoPath.subDirectory(path)?.value }))
			.filter((candidate) => candidate.repoPath && records[candidate.repoPath]);
		if (candidates.length === 0) return { hold: [], resolved: [], stage: paths };

		const conflicted = await asyncUtils.mapAsync(candidates, async ({ path, repoPath }) => ({
			// A record outlives its file: the reader deletes the article, or publication takes the one it
			// was told to let go. Reading it then throws, and the whole batch — the deletion included —
			// would never reach the index. Nothing left to hold: a file that is gone carries no markers.
			content: await this._fp.read(path).catch(() => ""),
			hasDisputedProperties: openDisputes(records[repoPath]!.properties).length > 0,
			deletionUndecided:
				!!records[repoPath] && (isFileConflict(records[repoPath]) || isDeletionOpen(records[repoPath])),
			path,
			repoPath,
		}));
		return partitionStagedPaths(paths, conflicted);
	}

	@trace({ level: Level.Internal })
	private async _push({
		data,
		onPush,
		onProgress,
		restoreIfFail = true,
		signal,
	}: {
		data: SourceData;
		onPush?: () => void | Promise<void>;
		onProgress?: PushOptions["onProgress"];
		restoreIfFail?: boolean;
		signal?: AbortSignal;
	}): Promise<void> {
		try {
			await this.storage.push(data, { onProgress, signal });
		} catch (e) {
			if (restoreIfFail && !(await this._hasIndexConflicts())) await this.gvc.restoreRepositoryState();
			await this.storage.updateSyncCount();
			throw e;
		}
		await onPush?.();
	}

	private async _hasIndexConflicts(): Promise<boolean> {
		try {
			return (await this.gvc.getChanges("index")).some((status) => status.status === FileStatus.conflict);
		} catch (error) {
			span()?.addEvent("index-conflicts-check-failed", { error: String(error) });
			return false;
		}
	}

	private async _applyStashWithConflicts(
		stashOid: GitStash,
		commitHeadBefore: GitVersion,
		branchNameBefore?: string,
	): Promise<GitMergeResultContent[]> {
		const stashResult = await replayStash(this.gvc, stashOid, { deleteAfterApply: false });

		if (!stashResult.length) {
			await this.gvc.deleteStash(stashOid);
			return [];
		}

		const state: RepositoryStashConflictState = {
			value: "stashConflict",
			data: {
				branchNameBefore,
				commitHeadBefore: commitHeadBefore.toString(),
				conflictFiles: stashResult,
				reverseMerge: true,
				stashHash: stashOid.toString(),
			},
		};
		await this._state.saveState(state);

		return this._state.stashConflictResolver.convertToMergeResultContent(stashResult);
	}

	private async _reportIncomingMoves(mine: Set<string>, before: GitVersion, after: GitVersion): Promise<void> {
		const manifest = this.conflictManifest;
		if (!manifest) return;

		const pulled = mine.size > 0 && !after.compare(before);
		const { files } = pulled
			? await this.gvc.diff({
					compare: { new: after, old: before, type: "tree" },
					renames: true,
					useMergeBase: false,
				})
			: { files: [] };
		await manifest.recordMoves(collectIncomingMoves(files, mine));
	}

	/** The last line of the gate the checkout command holds: every other caller of checkout meets it too. */
	private async _refuseWhileConflicted(): Promise<void> {
		if (await hasOpenConflicts(this)) throw new Error(t("git.publish.catalog-has-conflicts"));
	}

	/**
	 * Takes back what a pull that died halfway had written. Its checkout writes files before the index and
	 * HEAD, and the browser reads changes from the index alone: the leftovers were invisible, blocked every
	 * later pull, and went into the user's changes once something staged the whole working copy.
	 *
	 * The index is put back on every path the pull could touch — the stash left it at HEAD there. On disk
	 * only what is exactly as upstream has it goes back: anything else may be the user's.
	 */
	private async _undoPartialPull(head: GitVersion): Promise<void> {
		try {
			const upstreamRef = await this.gvc.getUpstreamRef();
			if (!upstreamRef) return;
			const upstream = await this.gvc.getHeadCommit(upstreamRef);

			const { files } = await this.gvc.diff({
				compare: { type: "tree", old: head, new: upstream },
				renames: false,
				useMergeBase: false,
			});
			if (!files.length) return;

			await this.gvc.restore(
				true,
				files.map((file) => file.path),
			);

			const writtenByPull: Path[] = [];
			for (const file of files) if (await this._isAsUpstream(file, upstream)) writtenByPull.push(file.path);
			if (writtenByPull.length) await this.gvc.restore(false, writtenByPull);

			span()?.addEvent("partial-pull-undone", {
				"paths.count": writtenByPull.length,
				paths: writtenByPull.slice(0, 50).map((path) => path.value),
			});
		} catch (error) {
			span()?.addEvent("partial-pull-undo-failed", { error: String(error) });
		}
	}

	private async _isAsUpstream(file: DiffTree2TreeFile, upstream: GitVersion): Promise<boolean> {
		const path = this._repoPath.join(file.path);
		const exists = await this._fp.exists(path);
		if (file.status === FileStatus.delete) return !exists;
		if (!exists) return false;
		return (await this._fp.read(path)) === (await this.gvc.showFileContent(file.path, upstream));
	}

	private _oneAtATime<T>(run: () => Promise<T>): Promise<T> {
		return withRepositoryLock(this.absolutePath.value, async () => {
			await this._restoreState();
			return run();
		});
	}

	@trace({ level: Level.Internal })
	private async _pull({
		data,
		onPull,
		stashOid: existingStash,
		caller,
	}: {
		data: SourceData;
		onPull?: () => void;
		stashOid?: GitStash;
		caller: MergeConflictCaller;
	}): Promise<PullResult> {
		let stashResult: GitMergeResult[] = [];
		const commitHeadBefore = await this.gvc.getCurrentVersion();

		const stashOid = existingStash ?? (await this.stash());
		await this._addDeletedStatusEvent("git-status-before-pull");

		const syncingState: RepositorySyncingState = {
			value: "syncing",
			data: {
				stashHash: stashOid?.toString(),
				commitHeadBefore: commitHeadBefore.toString(),
			},
		};
		await this._state.saveState(syncingState);

		let pullConflicts: GitMergeResult[] = [];

		try {
			pullConflicts = await this.storage.pull(data);
		} catch (e) {
			// The hard reset is here to undo a merge that got halfway, and it only makes sense if the
			// merge got anywhere at all. When it refused before touching anything — the checkout is safe,
			// so a file it cannot update stops it up front — HEAD is still where it was, and resetting
			// would throw away the working copy over a pull that never happened. That is a change the
			// stash may not hold: it carries what the index knew, and the refusal usually means the disk
			// held something the index did not.
			const headAfter = await this.gvc.getCurrentVersion();
			if (headAfter.toString() !== commitHeadBefore.toString())
				await this.gvc.reset({ mode: "hard", head: commitHeadBefore });
			await this._undoPartialPull(commitHeadBefore);

			if (stashOid) await this.gvc.applyStash(stashOid);
			await this._state.resetState();
			throw e;
		}

		if (pullConflicts.length)
			return await this._applyPullMergeConflictState(pullConflicts, stashOid, caller, commitHeadBefore);

		await this._addDeletedStatusEvent("git-status-after-pull-before-stash-apply");
		if (stashOid) stashResult = await this.gvc.applyStash(stashOid, { deleteAfterApply: false });
		await this._addDeletedStatusEvent("git-status-after-stash-apply");

		onPull?.();

		if (!stashResult.length) {
			if (stashOid) await this.gvc.deleteStash(stashOid);
			await this._state.resetState();
			return { mergeFiles: [], mergeConflict: false };
		}

		const state: RepositoryStashConflictState = {
			value: "stashConflict",
			data: {
				commitHeadBefore: commitHeadBefore.toString(),
				conflictFiles: stashResult,
				reverseMerge: true,
				stashHash: stashOid.toString(),
			},
		};

		await this._state.saveState(state);

		return {
			mergeFiles: await this._state.stashConflictResolver.convertToMergeResultContent(stashResult),
			mergeConflict: false,
		};
	}

	private async _applyPullMergeConflictState(
		conflicts: GitMergeResult[],
		stashOid: GitStash | null,
		caller: MergeConflictCaller,
		commitHeadBefore: GitVersion,
	): Promise<PullResult> {
		const state: RepositoryMergeConflictState = {
			value: "mergeConflict",
			data: {
				theirs: await this.gvc.getUpstreamRef(),
				commitHeadBefore: commitHeadBefore.toString(),
				conflictFiles: conflicts,
				reverseMerge: false,
				deleteAfterMerge: false,
				squash: false,
				caller,
				stashHash: stashOid?.toString(),
			},
		};

		await this._state.saveState(state);

		return {
			mergeFiles: await this._state.mergeConflictResolver.convertToMergeResultContent(conflicts),
			mergeConflict: true,
		};
	}
}
