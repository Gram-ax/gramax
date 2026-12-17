import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import { findMergeConflict } from "@ext/git/actions/MergeConflictHandler/logic/MergeConflictFinder";
import type { GitAutoMergerModel } from "@ext/git/core/GitAutoMerger/model/GitAutoMergerModel";
import type GitCommands from "@ext/git/core/GitCommands/GitCommands";
import type { MergeResult } from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";
import { GitCommentAutoMerger } from "@ext/markdown/elements/comment/edit/logic/GitCommentAutoMerger";

export class GitAutoMerger {
	private _autoMergers: GitAutoMergerModel[] = [new GitCommentAutoMerger()];

	constructor(
		private _fp: FileProvider,
		private _git: GitCommands,
		private _repoPath: Path,
	) {}

	async merge(mergeResult: MergeResult): Promise<MergeResult> {
		return await this._tryToAutoMerge(mergeResult);
	}

	private async _tryToAutoMerge(mergeResult: MergeResult): Promise<MergeResult> {
		const newMergeResult: MergeResult = [...mergeResult];
		const processedFiles: Map<string, string> = new Map();

		for (let i = 0; i < newMergeResult.length; i++) {
			const merge = newMergeResult[i];
			const mine = "mine" in merge ? merge.mine?.path : merge.ours;
			const incoming = "incoming" in merge ? merge.incoming?.path : merge.theirs;
			if (!mine) continue;

			const minePath = new Path(mine);
			const incomingPath = incoming ? new Path(incoming) : null;
			const oursPath = this._repoPath.join(minePath);
			const theirsPath = incomingPath ? this._repoPath.join(incomingPath) : null;

			let conflictedContent: string;
			let conflictedPath: Path;

			if ((await this._fp.exists(oursPath)) && !(await this._fp.isFolder(oursPath))) {
				conflictedContent = await this._fp.read(oursPath);
				conflictedPath = minePath;
			} else if (theirsPath && (await this._fp.exists(theirsPath)) && !(await this._fp.isFolder(theirsPath))) {
				conflictedContent = await this._fp.read(theirsPath);
				conflictedPath = incomingPath;
			}

			if (!conflictedContent || !conflictedPath) continue;

			const haveConflicts = findMergeConflict(conflictedContent).length > 0;
			if (!haveConflicts) continue;

			for (const autoMerger of this._autoMergers) {
				if (!autoMerger.canProceed(merge)) continue;
				const mergedContent = await autoMerger.proceed(conflictedContent);

				if (!mergedContent) continue;
				processedFiles.set(conflictedPath.value, mergedContent);
				newMergeResult[i] = null;

				break;
			}
		}

		await this._onAutoMergeSuccess(processedFiles);

		return newMergeResult.filter(Boolean);
	}

	private async _onAutoMergeSuccess(processedFiles: Map<string, string>): Promise<void> {
		// Most merges auto-merge nothing, and an empty list is not "no paths" by the time it reaches
		// git: `LibGit2Commands.add` turns it into `["."]`, which stages the whole working copy —
		// measured at 1135-1473 ms per merge on a catalog of 3448 files.
		if (!processedFiles.size) return;

		const paths: Path[] = [];
		for (const [file, content] of processedFiles) {
			const relativePath = new Path(file);
			await this._fp.write(this._repoPath.join(relativePath), content);
			paths.push(relativePath);
		}

		await this._git.add(paths, true);
	}
}
