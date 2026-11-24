import type MergeConflictCaller from "@ext/git/actions/MergeConflictHandler/model/MergeConflictCaller";
import type MergeData from "@ext/git/actions/MergeConflictHandler/model/MergeData";
import type { ConflictReport } from "@ext/git/core/Repository/Repository";

const toMergeData = (conflicts: ConflictReport, caller: MergeConflictCaller, reverseMerge?: boolean): MergeData =>
	conflicts.paths.length === 0
		? { ok: true }
		: { caller, conflictsPaths: conflicts.paths, mergeFiles: conflicts.files, ok: false, reverseMerge };

export default toMergeData;
