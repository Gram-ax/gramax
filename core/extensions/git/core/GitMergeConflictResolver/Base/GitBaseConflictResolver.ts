/* eslint-disable @typescript-eslint/no-unused-vars */

import haveConflictWithFileDelete from "@ext/git/actions/MergeConflictHandler/logic/haveConflictWithFileDelete";
import { MergeConflictParser } from "@ext/git/actions/MergeConflictHandler/Monaco/logic/mergeConflictParser";
import type GitMergeResult from "@ext/git/actions/MergeConflictHandler/model/GitMergeResult";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import type Repository from "@ext/git/core/Repository/Repository";
import type { RepositoryState } from "@ext/git/core/Repository/state/RepositoryState";
import type FileProvider from "../../../../../logic/FileProvider/model/FileProvider";
import Path from "../../../../../logic/FileProvider/Path/Path";
import type FileStructure from "../../../../../logic/FileStructue/FileStructure";
import type { GitMergeResultContent } from "../../../actions/MergeConflictHandler/model/GitMergeResultContent";

export default class GitBaseConflictResolver {
	constructor(
		protected _repo: Repository,
		private _fp: FileProvider,
		private _pathToRep: Path,
	) {}

	async abortMerge(_state: RepositoryState, _sourceData?: GitSourceData): Promise<GitMergeResult[]> {
		await this._repo.gvc.reset({ mode: "hard" });
		return [];
	}

	async convertToMergeResultContent(
		mergeResult: GitMergeResult[],
		fs?: FileStructure,
	): Promise<GitMergeResultContent[]> {
		return Promise.all(
			mergeResult.map(async (r): Promise<GitMergeResultContent> => {
				let content = "";
				if (await this._fp.exists(this._toRootPath(r.path)))
					content = await this._fp.read(this._toRootPath(r.path));
				return {
					...r,
					content,
					title: fs ? (fs.parseMarkdown(content).props.title ?? "") : "",
				};
			}),
		);
	}

	async resolveConflictedFiles(
		files: { path: string; content: string }[],
		_state: RepositoryState,
		_sourceData?: GitSourceData,
	): Promise<void> {
		await Promise.all(
			files.map(async (file) => {
				if (file.content) await this._fp.write(this._toRootPath(file.path), file.content);
				else await this._fp.delete(this._toRootPath(file.path));
			}),
		);
	}

	// Staging the whole working copy here took in whatever else lay on disk, invisible to the browser until then.
	protected _resolvedPaths(files: { path: string }[]): Path[] {
		return files.map((file) => new Path(file.path));
	}

	async isMergeStateValidate(files: GitMergeResult[]): Promise<boolean> {
		if (!files.length) return false;
		const contents = await this._contentsOnDisk(files);
		if (!contents.length) return true;
		return contents.every(({ content }) => MergeConflictParser.containsConflict(content));
	}

	protected async _pathsSettledOnDisk(files: GitMergeResult[]): Promise<Path[]> {
		const contents = await this._contentsOnDisk(files);
		return contents
			.filter(({ content }) => !MergeConflictParser.containsConflict(content))
			.map(({ path }) => new Path(path));
	}

	private async _contentsOnDisk(files: GitMergeResult[]): Promise<{ path: string; content: string }[]> {
		const contents: { path: string; content: string }[] = [];
		for (const file of files) {
			if (haveConflictWithFileDelete(file.status)) continue;
			if (!(await this._fp.exists(this._toRootPath(file.path)))) continue;
			contents.push({ path: file.path, content: await this._fp.read(this._toRootPath(file.path)) });
		}
		return contents;
	}

	private _toRootPath(path: string): Path {
		return this._pathToRep.join(new Path(path));
	}
}
