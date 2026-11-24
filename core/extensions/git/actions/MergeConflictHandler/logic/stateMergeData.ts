import { getExecutingEnvironment } from "@app/resolveModule/env";
import type FileStructure from "@core/FileStructue/FileStructure";
import MergeConflictCaller from "@ext/git/actions/MergeConflictHandler/model/MergeConflictCaller";
import type MergeData from "@ext/git/actions/MergeConflictHandler/model/MergeData";
import type Repository from "@ext/git/core/Repository/Repository";

/** `undefined` when the repository stands in no interrupted operation at all. */
const stateMergeData = async (repo: Repository, fs?: FileStructure): Promise<MergeData | undefined> => {
	const state = await repo.getState();
	const inner = state.inner;
	if (inner.value !== "mergeConflict" && inner.value !== "stashConflict") return;

	const isValid = getExecutingEnvironment() === "tauri" ? await state.isMergeStateValid() : true;
	if (!isValid) return { ok: true };

	return {
		caller:
			inner.value === "mergeConflict"
				? (inner.data.caller ?? MergeConflictCaller.Branch)
				: MergeConflictCaller.Sync,
		mergeFiles: await state.mergeConflictResolver.convertToMergeResultContent(inner.data.conflictFiles, fs),
		ok: false,
		reverseMerge: inner.data.reverseMerge,
	};
};

export default stateMergeData;
