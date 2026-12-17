import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type FileStructure from "@core/FileStructue/FileStructure";
import type GitMergeResult from "@ext/git/actions/MergeConflictHandler/model/GitMergeResult";
import type { GitMergeResultContent } from "@ext/git/actions/MergeConflictHandler/model/GitMergeResultContent";
import type MergeConflictCaller from "@ext/git/actions/MergeConflictHandler/model/MergeConflictCaller";
import finalizeConflictOperation from "@ext/git/core/GitConflict/logic/finalizeConflictOperation";
import { isFileConflict } from "@ext/git/core/GitConflict/logic/isOpenConflict";
import { getStateConflictFiles } from "@ext/git/core/GitConflict/logic/stateConflictFiles";
import type { ArticleConflictRecord, PendingConflictOperation } from "@ext/git/core/GitConflict/model/ArticleConflict";
import type { ResolvedMergeFile } from "@ext/git/core/GitMergeConflictResolver/Base/GitBaseConflictResolver";
import GitMergeConflictResolver from "@ext/git/core/GitMergeConflictResolver/Merge/GitMergeConflictResolver";
import GitStashConflictResolver from "@ext/git/core/GitMergeConflictResolver/Stash/GitStashConflictResolver";
import GitStash from "@ext/git/core/model/GitStash";
import type Repository from "@ext/git/core/Repository/Repository";
import { span } from "@ext/loggers/opentelemetry";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";

type State<K extends string, V extends object> = {
	value: K;
	data?: V;
};

export type RepositoryDefaultState = State<"default", null>;

export type RepositoryMergeConflictState = State<
	"mergeConflict",
	{
		deleteAfterMerge: boolean;
		squash: boolean;
		theirs: string;
		conflictFiles: GitMergeResult[];
		reverseMerge: boolean;
		branchNameBefore?: string;
		isMergeRequest?: boolean;
		caller?: MergeConflictCaller;
		stashHash?: string;
		/** What calling the merge off goes back to; the pull has already written every file that merged. */
		commitHeadBefore?: string;
	}
>;

export type RepositoryStashConflictState = State<
	"stashConflict",
	{
		stashHash: string;
		reverseMerge: true;
		conflictFiles: GitMergeResult[];
		commitHeadBefore: string;
		/**
		 * The branch `commitHeadBefore` belongs to, set only when a checkout raised the conflict.
		 *
		 * Aborting resets the branch the repository stands on. A sync raises the conflict on the branch
		 * it started from, so there is nothing to remember; a checkout leaves the repository on another
		 * branch entirely, and the abort has to come back before it resets anything.
		 */
		branchNameBefore?: string;
		/** An abort's stash replay already conflicted: the next abort drops the stash instead of replaying it again. */
		stashReapplyFailed?: boolean;
		/** Stashes a replay put back before this one conflicted: on disk, but still in `refs/stash` until it is resolved. */
		landedStashes?: string[];
	}
>;

type FailedReplay = Pick<
	RepositoryStashConflictState["data"],
	"stashHash" | "commitHeadBefore" | "conflictFiles" | "branchNameBefore"
>;

export type RepositoryCheckoutState = State<
	"checkout",
	{
		to: string;
	}
>;

export type RepositorySyncingState = State<
	"syncing",
	{
		stashHash?: string;
		commitHeadBefore: string;
	}
>;

/** A state file caught mid-write reads as garbage: an operation is being saved by another process. */
export type RepositoryUnreadableState = State<"unreadable", null>;

export type RepositoryState =
	| RepositoryDefaultState
	| RepositoryMergeConflictState
	| RepositoryStashConflictState
	| RepositoryCheckoutState
	| RepositorySyncingState;

const REPOSITORY_STATE_FILEPATH = ".git/gramax/state.json";

export default class RepositoryStateProvider {
	private _inner: RepositoryState;
	private _mergeConflictResolver: GitMergeConflictResolver;
	private _stashConflictResolver: GitStashConflictResolver;
	private _stashRestored: boolean;

	constructor(
		private _repo: Repository,
		private _repoPath: Path,
		private _fp: FileProvider,
	) {
		this._mergeConflictResolver = new GitMergeConflictResolver(this._repo, this._fp, this._repoPath);
		this._stashConflictResolver = new GitStashConflictResolver(this._repo, this._fp, this._repoPath);
	}

	get inner() {
		return this._inner || { value: "default" };
	}

	static async readFromDisk(fp: FileProvider, repoPath: Path): Promise<RepositoryState | RepositoryUnreadableState> {
		const path = RepositoryStateProvider._pathOf(repoPath);
		try {
			if (!(await fp.exists(path))) return { value: "default" };
			return JSON.parse(await fp.read(path));
		} catch (e) {
			span()?.recordException(e);
			return { value: "unreadable" };
		}
	}

	get stashRestored() {
		return this._stashRestored;
	}

	set stashRestored(value: boolean) {
		this._stashRestored = value;
	}

	get mergeConflictResolver() {
		return this._mergeConflictResolver;
	}

	get stashConflictResolver() {
		return this._stashConflictResolver;
	}

	async resolveMerge(files: ResolvedMergeFile[], data: SourceData) {
		const state = await this.getState();
		if (state.value !== "mergeConflict" && state.value !== "stashConflict") return;

		const pending = await this._deferOperation(state);
		if (state.value === "mergeConflict") {
			await this._mergeConflictResolver.resolveConflictedFiles(files, state, data, pending);
			if (!pending && state.data.deleteAfterMerge) await this._repo.deleteBranch(state.data.theirs, data);
		} else if (state.value === "stashConflict")
			await this._stashConflictResolver.resolveConflictedFiles(files, state, data, pending);
		await this._repo.events.emit("merge-resolved", {
			files,
			repo: this._repo,
			sourceData: data,
			state,
			stateProvider: this,
		});
		await this._finishMergeState(state);
	}

	private async _deferOperation(
		state: RepositoryMergeConflictState | RepositoryStashConflictState,
	): Promise<boolean> {
		const manifest = this._repo.conflictManifest;
		if (!manifest) return false;

		const { files } = await manifest.read();
		const records = Object.values(files).filter((record) => !isFileConflict(record));
		if (!records.length) return false;

		const merge = state.value === "mergeConflict" ? state.data : null;
		const stash = state.value === "stashConflict" ? state.data : null;
		const stashHash = stash?.stashHash ?? merge?.stashHash;
		await manifest.saveOperation(records[0].operationId, {
			branchNameBefore: state.data.branchNameBefore ?? null,
			// What calling the operation off goes back to. A merge needs it as much as a stash does: the
			// pull that conflicted has already written every file that merged cleanly, and the reader's
			// own work has nowhere to come back from without the stash it was put aside in.
			commitHeadBefore: stash?.commitHeadBefore ?? merge?.commitHeadBefore ?? null,
			deleteAfterMerge: merge?.deleteAfterMerge ?? false,
			incomingParentOid: records[0].incomingCommit.oid,
			isMergeRequest: merge?.isMergeRequest ?? false,
			kind: merge ? "merge" : "stash",
			oursBranch: (await this._repo.gvc.getCurrentBranchName(false)) ?? "",
			squash: merge?.squash ?? false,
			stashOids: stashHash ? [stashHash] : [],
			theirsBranch: merge?.theirs ?? "",
		});
		return true;
	}

	/** Answers whether the working copy was put back, which is what tells the caller to leave it alone. */
	async abortMerge(data: SourceData): Promise<boolean> {
		const state = await this.getState();
		const deferred = state.value !== "mergeConflict" && state.value !== "stashConflict";

		let reapplyConflicts: GitMergeResult[] = [];
		if (state.value === "mergeConflict")
			reapplyConflicts = await this._mergeConflictResolver.abortMerge(state, data);
		else if (state.value === "stashConflict")
			reapplyConflicts = await this._stashConflictResolver.abortMerge(state, data);

		const { rewound, failedReplay } = await this._discardPendingOperations(data, deferred);

		if (state.value === "stashConflict" && reapplyConflicts.length) {
			await this._rearmStashConflict({
				stashHash: state.data.stashHash,
				commitHeadBefore: state.data.commitHeadBefore,
				conflictFiles: reapplyConflicts,
				branchNameBefore: state.data.branchNameBefore,
			});
			return true;
		}
		if (failedReplay) {
			await this._rearmStashConflict(failedReplay);
			return true;
		}

		if (state.value === "mergeConflict" || state.value === "stashConflict") await this._finishMergeState(state);
		return !deferred || rewound;
	}

	/** A tracked conflict again, not the incoming side: nothing for the caller of `abortMerge` to overwrite. */
	private _rearmStashConflict(replay: FailedReplay): Promise<void> {
		return this.saveState({
			value: "stashConflict",
			data: { ...replay, reverseMerge: true, stashReapplyFailed: true },
		});
	}

	private async _discardPendingOperations(
		data: SourceData,
		rewind: boolean,
	): Promise<{ rewound: boolean; failedReplay: FailedReplay | null }> {
		const manifest = this._repo.conflictManifest;
		if (!manifest) return { rewound: false, failedReplay: null };

		let rewound = false;
		let failedReplay: FailedReplay | null = null;
		const { operations } = await manifest.read();
		for (const [id, operation] of Object.entries(operations)) {
			// A merge rewinds the same way a stash does: back to the branch and the commit the operation
			// recorded, then the reader's own work replayed on top of it. After a replay conflicted, rewinding
			// another operation would reset its markers away, so that operation's stash stays in `refs/stash`.
			if (rewind && !failedReplay && (operation.stashOids.length || operation.commitHeadBefore)) {
				const conflicts = await this._stashConflictResolver.abortDeferred(operation, data);
				if (conflicts.length) failedReplay = await this._failedReplayOf(operation, conflicts);
				rewound = true;
			} else if (!failedReplay) {
				for (const oid of operation.stashOids) await this._repo.gvc.deleteStash(new GitStash(oid));
			}
			await manifest.removeOperation(id);
		}
		return { rewound, failedReplay };
	}

	private async _failedReplayOf(
		operation: PendingConflictOperation,
		conflicts: GitMergeResult[],
	): Promise<FailedReplay> {
		return {
			stashHash: operation.stashOids.at(-1),
			commitHeadBefore: operation.commitHeadBefore ?? (await this._repo.gvc.getCurrentVersion()).toString(),
			conflictFiles: conflicts,
			branchNameBefore: operation.branchNameBefore ?? undefined,
		};
	}

	/**
	 * A merge that stashed the reader's own work puts it back when the merge is over — resolved or
	 * called off — and what refuses to replay becomes the next conflict rather than a lost stash.
	 */
	private async _finishMergeState(state: RepositoryMergeConflictState | RepositoryStashConflictState) {
		if (state.value !== "mergeConflict" || !state.data.stashHash) {
			await this.resetState();
			return;
		}

		const stash = new GitStash(state.data.stashHash);
		const commitHeadBefore = await this._repo.gvc.getCurrentVersion();
		let conflicts: GitMergeResult[];
		try {
			conflicts = await this._repo.gvc.applyStash(stash, { deleteAfterApply: false });
		} catch {
			await this.resetState();
			return;
		}

		if (!conflicts.length) {
			await this._repo.gvc.deleteStash(stash);
			await this.resetState();
			return;
		}

		await this.saveState({
			value: "stashConflict",
			data: {
				stashHash: stash.toString(),
				commitHeadBefore: commitHeadBefore.toString(),
				conflictFiles: conflicts,
				reverseMerge: true,
			},
		});
	}

	async isMergeStateValid(): Promise<boolean> {
		const state = await this.getState();
		if (state.value === "mergeConflict" || state.value === "stashConflict") {
			const isValid = await this._mergeConflictResolver.isMergeStateValidate(state.data.conflictFiles);
			if (isValid) return true;
			if (state.value === "stashConflict") await this._stashConflictResolver.settleOnDisk(state);
			await this._finishMergeState(state);
			return false;
		}
	}

	async convertToMergeResultContent(
		mergeResult: GitMergeResult[],
		fs?: FileStructure,
	): Promise<GitMergeResultContent[]> {
		return this._mergeConflictResolver.convertToMergeResultContent(mergeResult, fs);
	}

	async abortCheckoutState() {
		if (this._inner.value !== "checkout") return;
		await this.resetState();
	}

	async getState(): Promise<RepositoryState> {
		if (!this._inner) await this._read();
		return this._inner;
	}

	resetState(): Promise<void> {
		return this.saveState({ value: "default" });
	}

	async discardConflicts(paths: Path[]): Promise<void> {
		if (!paths.length) return;
		const discarded = paths.map((path) => path.value);
		await this._repo.conflictManifest?.apply({ remove: discarded });

		const state = await this.getState();
		if (state.value === "mergeConflict" || state.value === "stashConflict") {
			const discardedSet = new Set(discarded);
			const remaining = state.data.conflictFiles.filter((file) => !discardedSet.has(file.path));
			if (remaining.length !== state.data.conflictFiles.length) {
				if (remaining.length > 0) {
					await this.saveState(
						state.value === "mergeConflict"
							? { ...state, data: { ...state.data, conflictFiles: remaining } }
							: { ...state, data: { ...state.data, conflictFiles: remaining } },
					);
				} else {
					const pending = await this._deferOperation(state);
					if (!pending && state.value === "stashConflict") {
						await this._stashConflictResolver.resolveConflictedFiles([], state, null, false);
					}
					await this._finishMergeState(state);
				}
			}
		}

		await finalizeConflictOperation(this._repo, null);
		this._repo.resetCachedStatus?.();
	}

	async saveState(state: RepositoryState): Promise<void> {
		this._inner = state;
		await this._write();
		await this._syncManifestFileConflicts(state);
	}

	private async _syncManifestFileConflicts(state: RepositoryState): Promise<void> {
		const manifest = this._repo.conflictManifest;
		if (!manifest) return;

		const existing = (await manifest.read()).files;
		const conflictFiles = getStateConflictFiles(state);
		const activePaths = new Set(conflictFiles.map((file) => file.path));

		const remove = Object.values(existing)
			.filter((record) => isFileConflict(record) && !activePaths.has(record.path))
			.map((record) => record.path);

		const upsert: ArticleConflictRecord[] = [];
		for (const file of conflictFiles) {
			const current = existing[file.path];
			if (current && !isFileConflict(current)) continue;
			const next: ArticleConflictRecord = {
				base: file.base ?? null,
				incoming: file.incoming ?? null,
				incomingChange: file.incomingChange,
				incomingCommit: file.incomingCommit ?? {
					authorEmail: "",
					authorName: "",
					oid: "",
					timestamp: 0,
				},
				kind: "file",
				mineFallback: file.mineFallback ?? null,
				operationId: `${file.incomingCommit?.oid ?? state.value}:${file.path}`,
				path: file.path,
				properties: [],
				unresolvedCount: 1,
			};
			if (!current || JSON.stringify(current) !== JSON.stringify(next)) upsert.push(next);
		}

		if (upsert.length || remove.length) await manifest.apply({ remove, upsert });
	}

	private async _write(): Promise<void> {
		const path = this._path();
		if (!(await this._fp.exists(path.parentDirectoryPath))) await this._fp.mkdir(path.parentDirectoryPath);
		return this._fp.write(path, JSON.stringify(this._inner));
	}

	private async _read() {
		if (await this._fp.exists(this._path())) {
			this._inner = JSON.parse(await this._fp.read(this._path()));
			return;
		}
		this._inner = { value: "default" };
		await this._write();
	}

	private _path(): Path {
		return RepositoryStateProvider._pathOf(this._repoPath);
	}

	private static _pathOf(repoPath: Path): Path {
		return repoPath.join(new Path([REPOSITORY_STATE_FILEPATH]));
	}
}
