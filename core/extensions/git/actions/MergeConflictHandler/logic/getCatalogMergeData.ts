import { getExecutingEnvironment } from "@app/resolveModule/env";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type FileStructure from "@core/FileStructue/FileStructure";
import MergeConflictCaller from "@ext/git/actions/MergeConflictHandler/model/MergeConflictCaller";
import type MergeData from "@ext/git/actions/MergeConflictHandler/model/MergeData";
import hasOpenConflicts from "@ext/git/core/GitConflict/logic/hasOpenConflicts";
import isOpenConflict, { isFileConflict } from "@ext/git/core/GitConflict/logic/isOpenConflict";

const holdsArticleConflicts = async (catalog: Catalog) => {
	const manifest = catalog.repo.conflictManifest;
	return (
		!!manifest &&
		Object.values((await manifest.read()).files).some((record) => !isFileConflict(record) && isOpenConflict(record))
	);
};

const getCatalogMergeData = async (catalog: Catalog, fs: FileStructure): Promise<MergeData> => {
	const storage = catalog?.repo.storage;
	if (!storage) return;
	const state = await catalog.repo.getState();

	const isTauri = getExecutingEnvironment() === "tauri";

	if (state.inner.value === "mergeConflict" || state.inner.value === "stashConflict") {
		const isValid = isTauri ? await state.isMergeStateValid() : true;
		if (!isValid) return { ok: true };
		return {
			// Files left beside conflicts the articles took in are answered from the publish panel; the
			// modal over them offered only to abort, which threw the answered articles away too.
			deferred: await holdsArticleConflicts(catalog),
			ok: false,
			caller:
				state.inner.value === "mergeConflict"
					? (state.inner.data.caller ?? MergeConflictCaller.Branch)
					: MergeConflictCaller.Sync,
			mergeFiles: await state.mergeConflictResolver.convertToMergeResultContent(
				state.inner.data.conflictFiles,
				fs,
			),
			reverseMerge: state.inner.data.reverseMerge,
		};
	}
	// A conflict every article could show is deferred into the manifest and the repository state goes
	// back to `default`. Asking the state alone tells a reload the catalog is fine, and the caller
	// then goes on to pull over a merge that is still waiting for an answer.
	if (await hasOpenConflicts(catalog.repo)) {
		return {
			caller: MergeConflictCaller.Sync,
			deferred: true,
			mergeFiles: [],
			ok: false,
			reverseMerge: undefined,
		};
	}

	return { ok: true, stashRestored: state.stashRestored };
};

export default getCatalogMergeData;
