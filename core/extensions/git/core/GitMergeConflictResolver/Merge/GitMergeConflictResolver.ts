import type GitMergeResult from "@ext/git/actions/MergeConflictHandler/model/GitMergeResult";
import type Repository from "@ext/git/core/Repository/Repository";
import type { RepositoryMergeConflictState } from "@ext/git/core/Repository/state/RepositoryState";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";
import type FileProvider from "../../../../../logic/FileProvider/model/FileProvider";
import type Path from "../../../../../logic/FileProvider/Path/Path";
import GitBaseConflictResolver, { type ResolvedMergeFile } from "../Base/GitBaseConflictResolver";

export default class GitMergeConflictResolver extends GitBaseConflictResolver {
	constructor(
		protected _repo: Repository,
		fp: FileProvider,
		pathToRep: Path,
	) {
		super(_repo, fp, pathToRep);
	}

	async abortMerge(state: RepositoryMergeConflictState, data: SourceData): Promise<GitMergeResult[]> {
		await super.abortMerge(state);
		const branchNameBefore = state.data.branchNameBefore;
		if (branchNameBefore) {
			await this._repo.checkout({ data, branch: branchNameBefore, restoring: true });
		}
		return [];
	}

	async resolveConflictedFiles(
		files: ResolvedMergeFile[],
		state: RepositoryMergeConflictState,
		data: SourceData,
		deferred = false,
	): Promise<void> {
		await super.resolveConflictedFiles(files, state);
		if (deferred) return;
		const gvc = this._repo.gvc;

		const currentBranch = (await gvc.getCurrentBranch()).toString();
		await gvc.add(this._resolvedPaths(files), true);
		const parents = state.data.squash ? [currentBranch] : [currentBranch, state.data.theirs];
		const message = await gvc.formatMergeMessage(data, {
			theirs: state.data.theirs,
			squash: state.data.squash,
			isMergeRequest: state.data.isMergeRequest,
		});
		// Named, because a commit without files stages the whole working copy first.
		const merged = (await gvc.getChanges("index")).map((change) => change.path);
		await gvc.commit(message, data, parents, merged);
		await this._repo.storage?.push(data);
	}
}
