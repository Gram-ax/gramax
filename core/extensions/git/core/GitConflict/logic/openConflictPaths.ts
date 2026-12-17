import type FileProvider from "@core/FileProvider/model/FileProvider";
import type Path from "@core/FileProvider/Path/Path";
import ConflictManifestProvider from "@ext/git/core/GitConflict/ConflictManifestProvider";
import isOpenConflict from "@ext/git/core/GitConflict/logic/isOpenConflict";
import { getStateConflictFiles, getStateConflictPaths } from "@ext/git/core/GitConflict/logic/stateConflictFiles";
import RepositoryStateProvider from "@ext/git/core/Repository/state/RepositoryState";

export { getStateConflictFiles, getStateConflictPaths };

export const readOpenConflictPaths = async (fp: FileProvider, repoPath: Path): Promise<Set<string>> => {
	const state = await RepositoryStateProvider.readFromDisk(fp, repoPath);
	const paths = getStateConflictPaths(state);
	const manifest = await new ConflictManifestProvider(repoPath, fp).read();
	for (const record of Object.values(manifest.files)) {
		if (isOpenConflict(record)) paths.add(record.path);
	}
	return paths;
};
