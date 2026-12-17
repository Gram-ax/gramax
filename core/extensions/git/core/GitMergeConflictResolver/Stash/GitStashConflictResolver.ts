/* eslint-disable @typescript-eslint/no-unused-vars */

import type GitMergeResult from "@ext/git/actions/MergeConflictHandler/model/GitMergeResult";
import type { PendingConflictOperation } from "@ext/git/core/GitConflict/model/ArticleConflict";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import GitStash from "@ext/git/core/model/GitStash";
import { GitVersion } from "@ext/git/core/model/GitVersion";
import type Repository from "@ext/git/core/Repository/Repository";
import type { RepositoryStashConflictState } from "@ext/git/core/Repository/state/RepositoryState";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";
import type FileProvider from "../../../../../logic/FileProvider/model/FileProvider";
import type Path from "../../../../../logic/FileProvider/Path/Path";
import GitBaseConflictResolver, { type ResolvedMergeFile } from "../Base/GitBaseConflictResolver";
import replayStash from "./replayStash";

export default class GitStashConflictResolver extends GitBaseConflictResolver {
	constructor(
		protected _repo: Repository,
		fp: FileProvider,
		pathToRep: Path,
	) {
		super(_repo, fp, pathToRep);
	}

	async abortMerge(state: RepositoryStashConflictState, data: SourceData): Promise<GitMergeResult[]> {
		await super.abortMerge(state);

		// `commitHeadBefore` is a commit on `branchNameBefore`, and `reset --hard` moves whichever branch
		// is checked out. When a checkout raised the conflict that is no longer the same branch, and
		// resetting here would point the branch just checked out at another branch's commit — everything
		// committed on it is then gone from the working copy. Go back first; the reset then undoes the
		// checkout the way the user asked for.
		const branchNameBefore = state.data.branchNameBefore;
		if (branchNameBefore && branchNameBefore !== (await this._repo.gvc.getCurrentBranchName(false)))
			await this._repo.gvc.checkoutToBranch(data as GitSourceData, branchNameBefore, true);

		const commitHeadBefore = state.data.commitHeadBefore;
		if (commitHeadBefore) await this._repo.gvc.reset({ mode: "hard", head: new GitVersion(commitHeadBefore) });

		const stashHash = new GitStash(state.data.stashHash);
		// Left in `refs/stash`, it would be replayed into the same conflict on the next catalog open.
		if (state.data.stashReapplyFailed) {
			await this._repo.gvc.deleteStash(stashHash);
			return [];
		}

		// A conflicting replay keeps the stash: it is the only copy of the local changes left.
		const conflicts = await replayStash(this._repo.gvc, stashHash, { deleteAfterApply: false });
		if (conflicts.length) return conflicts;

		await this._repo.gvc.deleteStash(stashHash);
		return [];
	}

	/** Left in `refs/stash`, a stash whose conflict was settled by editing the files is replayed into it on the next open. */
	async settleOnDisk(state: RepositoryStashConflictState): Promise<void> {
		const settled = await this._pathsSettledOnDisk(state.data.conflictFiles);
		if (settled.length) await this._repo.gvc.add(settled, true);

		const operations = Object.values((await this._repo.conflictManifest?.read())?.operations ?? {});
		if (operations.some((operation) => operation.stashOids.includes(state.data.stashHash))) return;
		await this._repo.gvc.deleteStash(new GitStash(state.data.stashHash));
	}

	async abortDeferred(operation: PendingConflictOperation, data: SourceData): Promise<GitMergeResult[]> {
		await this._repo.gvc.reset({ mode: "hard" });

		if (
			operation.branchNameBefore &&
			operation.branchNameBefore !== (await this._repo.gvc.getCurrentBranchName(false))
		)
			await this._repo.gvc.checkoutToBranch(data as GitSourceData, operation.branchNameBefore, true);

		if (operation.commitHeadBefore)
			await this._repo.gvc.reset({ mode: "hard", head: new GitVersion(operation.commitHeadBefore) });

		// The last stash is the whole working copy as it stood when the latest round put it aside; the
		// rounds before it are states that one already contains, and replaying them over it would be a
		// conflict with the user's own earlier work.
		const superseded = operation.stashOids.slice(0, -1);
		const newest = operation.stashOids.at(-1);
		let conflicts: GitMergeResult[] = [];
		if (newest) {
			const stash = new GitStash(newest);
			// A conflicting replay keeps the stash, as `abortMerge` does: the caller raises it as a conflict.
			conflicts = await replayStash(this._repo.gvc, stash, { deleteAfterApply: false });
			if (!conflicts.length) await this._repo.gvc.deleteStash(stash);
		}
		for (const oid of superseded) await this._repo.gvc.deleteStash(new GitStash(oid));
		return conflicts;
	}

	async resolveConflictedFiles(
		files: ResolvedMergeFile[],
		state: RepositoryStashConflictState,
		_data: SourceData,
		deferred = false,
	): Promise<void> {
		await super.resolveConflictedFiles(files, state);

		// to remove conflicted files in status
		if (!deferred) {
			await this._repo.gvc.add(this._resolvedPaths(files), true);
			for (const landed of state.data.landedStashes ?? []) await this._repo.gvc.deleteStash(new GitStash(landed));
			await this._repo.gvc.deleteStash(new GitStash(state.data.stashHash));
			return;
		}

		// A deferred operation keeps its stash: it is the only copy of the working copy as it was
		// before the sync, and calling the operation off has to put that back. The manifest names it,
		// which is what keeps the reopen recovery from replaying it into the conflict being resolved;
		// `finalizeConflictOperation` drops it once the decisions are published or the next sync starts.
	}
}
