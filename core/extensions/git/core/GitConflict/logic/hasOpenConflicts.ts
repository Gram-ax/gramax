import isOpenConflict from "@ext/git/core/GitConflict/logic/isOpenConflict";
import type Repository from "@ext/git/core/Repository/Repository";

/**
 * Whether the catalog is still in the middle of a conflict somebody has to answer.
 *
 * A sync or a branch switch over one of these is not just premature: stashing an index that holds
 * unmerged entries resets it first, so the conflict — the only record git itself keeps of it — is
 * gone, and the stash of the operation that was holding the reader's work is replayed over whatever
 * the second pull brought. The deferred form has none of that in the repository state, only in the
 * manifest, which is why both are asked.
 */
const hasOpenConflicts = async (repo: Repository): Promise<boolean> => {
	const state = (await repo.getState()).inner;
	if (state.value === "mergeConflict" || state.value === "stashConflict") return true;

	const manifest = repo.conflictManifest;
	if (!manifest) return false;

	const { files, operations } = await manifest.read();
	if (manifest.unreadable) return true;
	// A settled operation still holds its stash and owes a merge commit; publishing is what ends it.
	return Object.keys(operations).length > 0 || Object.values(files).some(isOpenConflict);
};

export default hasOpenConflicts;
