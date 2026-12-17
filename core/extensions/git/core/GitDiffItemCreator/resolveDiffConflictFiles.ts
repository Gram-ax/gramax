import Path from "@core/FileProvider/Path/Path";
import asyncUtils from "@core/utils/asyncUtils";
import type { DiffTree2TreeFile } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import { isFileConflict } from "@ext/git/core/GitConflict/logic/isOpenConflict";
import resolveConflictStatus from "@ext/git/core/GitConflict/logic/resolveConflictStatus";
import { getStateConflictFiles, getStateConflictPaths } from "@ext/git/core/GitConflict/logic/stateConflictFiles";
import type Repository from "@ext/git/core/Repository/Repository";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

const resolveDiffConflictFiles = async (
	repo: Repository | undefined,
	rawFiles: DiffTree2TreeFile[],
	isWorkingCopyDiff: boolean,
): Promise<DiffTree2TreeFile[]> => {
	if (!repo) return rawFiles;

	const state = isWorkingCopyDiff ? (await repo.getState?.())?.inner : undefined;
	const stateConflictFiles = getStateConflictFiles(state);
	if (!repo.conflictManifest && !stateConflictFiles.length) return rawFiles;

	const manifest = (await repo.conflictManifest?.read()) ?? { files: {}, operations: {} };
	const stateConflictPaths = isWorkingCopyDiff ? getStateConflictPaths(state) : undefined;
	const files = await asyncUtils.mapAsync(rawFiles, async (file) => ({
		...file,
		status: await resolveConflictStatus(
			repo,
			manifest,
			{ path: file.path, status: file.status },
			stateConflictPaths,
		),
	}));
	const visibleFiles = files.filter((file) => file.status !== FileStatus.current);
	const seen = new Set(visibleFiles.map((file) => file.path.value));
	const missingFileConflictPaths = isWorkingCopyDiff
		? [
				...Object.values(manifest.files)
					.filter((record) => isFileConflict(record) && !record.deleteOnFinish)
					.map((record) => record.path),
				...stateConflictFiles.map((file) => file.path),
			]
		: [];
	const missingStateConflicts: DiffTree2TreeFile[] = [];
	for (const conflictPath of missingFileConflictPaths) {
		if (seen.has(conflictPath) || manifest.files[conflictPath]?.deleteOnFinish) continue;
		seen.add(conflictPath);
		missingStateConflicts.push({
			added: 0,
			deleted: 0,
			isLfs: false,
			oldPath: new Path(conflictPath),
			path: new Path(conflictPath),
			size: 0,
			status: FileStatus.conflict,
		});
	}

	return [...visibleFiles, ...missingStateConflicts];
};

export default resolveDiffConflictFiles;
