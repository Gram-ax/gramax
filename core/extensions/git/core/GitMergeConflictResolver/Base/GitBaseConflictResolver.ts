/* eslint-disable @typescript-eslint/no-unused-vars */

import { isNotFound } from "@core/FileProvider/DiskFileProvider/DFPIOError";
import haveConflictWithFileDelete from "@ext/git/actions/MergeConflictHandler/logic/haveConflictWithFileDelete";
import { MergeConflictParser } from "@ext/git/actions/MergeConflictHandler/Monaco/logic/mergeConflictParser";
import type GitMergeResult from "@ext/git/actions/MergeConflictHandler/model/GitMergeResult";
import { applyFrozenConflictSide } from "@ext/git/core/GitConflict/logic/applyFrozenConflictSide";
import { isBinaryBuffer } from "@ext/git/core/GitConflict/logic/isBinaryBuffer";
import { getStateConflictFiles } from "@ext/git/core/GitConflict/logic/stateConflictFiles";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import type Repository from "@ext/git/core/Repository/Repository";
import type { RepositoryState } from "@ext/git/core/Repository/state/RepositoryState";
import type FileProvider from "../../../../../logic/FileProvider/model/FileProvider";
import Path from "../../../../../logic/FileProvider/Path/Path";
import type FileStructure from "../../../../../logic/FileStructue/FileStructure";
import type { GitMergeResultContent } from "../../../actions/MergeConflictHandler/model/GitMergeResultContent";

export type ResolvedMergeFile = {
	path: string;
	content: string;
	isBinary?: boolean;
	resolvedSide?: "mine" | "incoming";
};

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
				const target = this._toRootPath(r.path);
				const diskBytes = (await this._fp.exists(target)) ? await this._fp.readAsBinary(target) : undefined;
				if (await this._isBinaryConflict(r, diskBytes)) {
					return {
						...r,
						content: "",
						title: "",
						isBinary: true,
					};
				}
				const content = diskBytes ? diskBytes.toString("utf8") : "";
				return {
					...r,
					content,
					title: fs ? (fs.parseMarkdown(content).props.title ?? "") : "",
				};
			}),
		);
	}

	async resolveConflictedFiles(
		files: ResolvedMergeFile[],
		state: RepositoryState,
		_sourceData?: GitSourceData,
	): Promise<void> {
		const conflictFiles = getStateConflictFiles(state);
		await Promise.all(
			files.map(async (file) => {
				const target = this._toRootPath(file.path);
				if (file.isBinary) {
					const conflict = conflictFiles.find((item) => item.path === file.path);
					const manifest = this._repo.conflictManifest;
					if (!conflict || !manifest || !file.resolvedSide) {
						throw new Error(`Cannot resolve binary conflict for ${file.path}`);
					}
					await applyFrozenConflictSide(this._fp, manifest, target, conflict, file.resolvedSide);
					return;
				}
				if (file.content) await this._fp.write(target, file.content);
				else await this._fp.delete(target);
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

	private async _isBinaryConflict(r: GitMergeResult, diskBytes?: Buffer): Promise<boolean> {
		if (diskBytes && isBinaryBuffer(diskBytes)) return true;
		const manifest = this._repo.conflictManifest;
		if (!manifest) return false;
		for (const side of [r.mineFallback, r.incoming]) {
			if (!side) continue;
			try {
				const bytes = await manifest.readSnapshotAsBinary(side);
				if (bytes && isBinaryBuffer(bytes)) return true;
			} catch (error) {
				if (!isNotFound(error)) throw error;
			}
		}
		return false;
	}

	private async _contentsOnDisk(files: GitMergeResult[]): Promise<{ path: string; content: string }[]> {
		const contents: { path: string; content: string }[] = [];
		for (const file of files) {
			if (haveConflictWithFileDelete(file.status)) continue;
			const target = this._toRootPath(file.path);
			if (!(await this._fp.exists(target))) continue;
			const bytes = await this._fp.readAsBinary(target);
			if (!bytes || (await this._isBinaryConflict(file, bytes))) continue;
			contents.push({ path: file.path, content: bytes.toString("utf8") });
		}
		return contents;
	}

	private _toRootPath(path: string): Path {
		return this._pathToRep.join(new Path(path));
	}
}
